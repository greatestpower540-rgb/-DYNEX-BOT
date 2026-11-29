import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View
} from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import AuthScreen from "./AuthScreen";

export default function ConnectedDeveloperToolsScreen({
  session,
  authReady,
  onSignedIn,
  onSignOut,
  apiBaseUrl
}) {
  const [loading, setLoading] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [installations, setInstallations] = useState([]);
  const [repositories, setRepositories] = useState([]);
  const [error, setError] = useState("");

  const request = useCallback(async (path, options = {}) => {
    if (!session?.access_token) throw new Error("Sign in to DYNEX first.");
    const response = await fetch(apiBaseUrl + path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + session.access_token,
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The DYNEX server could not complete this request.");
    return data;
  }, [apiBaseUrl, session?.access_token]);

  const refresh = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    setError("");
    try {
      const [statusData, repoData] = await Promise.all([
        request("/integrations/github/status"),
        request("/integrations/github/repos")
      ]);
      setInstallations(statusData.installations || []);
      setRepositories(repoData.repositories || []);
    } catch (requestError) {
      setError(requestError?.message || "Could not load connected developer tools.");
    } finally {
      setLoading(false);
    }
  }, [request, session?.access_token]);

  useEffect(() => {
    if (session?.access_token) refresh();
  }, [session?.access_token, refresh]);

  const connectGitHub = async () => {
    if (connecting) return;
    setConnecting(true);
    setError("");
    try {
      const result = await request("/integrations/github/connect", { method: "POST", body: "{}" });
      if (!result.authorization_url) throw new Error("The GitHub authorization link was not returned.");
      const callbackUrl = Linking.createURL("integrations/github/connected", { scheme: "dynexbot" });
      const authResult = await WebBrowser.openAuthSessionAsync(result.authorization_url, callbackUrl);
      if (authResult.type === "success") {
        await refresh();
      } else if (authResult.type === "cancel" || authResult.type === "dismiss") {
        setError("GitHub connection was cancelled. You can connect whenever you are ready.");
      }
    } catch (connectError) {
      setError(connectError?.message || "Could not start GitHub authorization.");
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = (installation) => {
    Alert.alert(
      "Disconnect GitHub",
      "DYNEX will stop using this GitHub installation. The DYNEX App may still remain installed in your GitHub settings.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Disconnect",
          style: "destructive",
          onPress: async () => {
            try {
              await request("/integrations/github?installation_id=" + encodeURIComponent(installation.installation_id), { method: "DELETE" });
              await refresh();
            } catch (disconnectError) {
              setError(disconnectError?.message || "Could not disconnect GitHub.");
            }
          }
        }
      ]
    );
  };

  if (!authReady) {
    return <View style={styles.center}><ActivityIndicator color="#218B55" /><Text style={styles.muted}>Checking your DYNEX account…</Text></View>;
  }

  if (!session) {
    return (
      <ScrollView contentContainerStyle={styles.page}>
        <AuthScreen onSignedIn={onSignedIn} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.page}>
      <Text style={styles.eyebrow}>DYNEX WORKSPACE</Text>
      <Text style={styles.title}>Connected Developer Tools</Text>
      <Text style={styles.subtitle}>Authorize DYNEX to work with selected repositories in your coding accounts.</Text>

      <View style={styles.accountCard}>
        <View style={styles.accountTop}>
          <View style={styles.githubIcon}><Text style={styles.githubIconText}>●</Text></View>
          <View style={styles.accountCopy}>
            <Text style={styles.accountName}>GitHub</Text>
            <Text style={styles.accountDescription}>Connect repositories you choose</Text>
          </View>
          <View style={styles.statusPill}><Text style={styles.statusText}>{installations.length ? "CONNECTED" : "NOT CONNECTED"}</Text></View>
        </View>
        <Text style={styles.permissionCopy}>DYNEX uses a GitHub App installation. You choose which repositories to share. Access is limited to the permissions shown during GitHub installation.</Text>
        <Pressable style={styles.connectButton} onPress={connectGitHub} disabled={connecting}>
          {connecting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.connectButtonText}>{installations.length ? "＋  Add GitHub account" : "Connect GitHub"}</Text>}
        </Pressable>
      </View>

      {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Authorized accounts</Text>
        <Pressable onPress={refresh} disabled={loading}><Text style={styles.refreshText}>Refresh</Text></Pressable>
      </View>
      {loading ? <View style={styles.loadingRow}><ActivityIndicator color="#218B55" /><Text style={styles.muted}>Loading your repositories…</Text></View> : null}
      {!loading && installations.length === 0 ? <Text style={styles.emptyText}>No GitHub account connected yet.</Text> : null}
      {installations.map(item => (
        <View key={String(item.installation_id)} style={styles.installationRow}>
          <View style={styles.installationCopy}>
            <Text style={styles.installationName}>{item.account_login}</Text>
            <Text style={styles.installationMeta}>{item.account_type} account · Installation {item.installation_id}</Text>
          </View>
          <Pressable onPress={() => disconnect(item)}><Text style={styles.disconnectText}>Disconnect</Text></Pressable>
        </View>
      ))}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Available repositories</Text>
        <Text style={styles.countText}>{repositories.length}</Text>
      </View>
      {!loading && repositories.length === 0 ? <Text style={styles.emptyText}>Your selected repositories will appear here after GitHub is connected.</Text> : null}
      {repositories.map(repo => (
        <View key={String(repo.id)} style={styles.repoCard}>
          <View style={styles.repoHeader}>
            <Text style={styles.repoName} numberOfLines={1}>{repo.full_name}</Text>
            <Text style={styles.visibility}>{repo.private ? "PRIVATE" : "PUBLIC"}</Text>
          </View>
          <Text style={styles.repoMeta}>Default branch: {repo.default_branch || "Not available"}</Text>
          <Text style={styles.repoPermission}>{repo.permissions?.push ? "Code changes can be proposed" : "Read-only access"}</Text>
        </View>
      ))}

      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>Code-building workflow</Text>
        <Text style={styles.noticeText}>The connection and repository access layer is being built first. The DYNEX coding agent will be enabled only after the DYNEX Brain and repository-editing workflow pass their tests. When enabled, changes will be submitted as draft pull requests for your review. DYNEX will not merge or deploy automatically.</Text>
      </View>
      <Pressable style={styles.signOutButton} onPress={onSignOut}><Text style={styles.signOutText}>Sign out of DYNEX</Text></Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root:{flex:1,backgroundColor:"#FFFFFF"},
  page:{padding:18,paddingBottom:36,flexGrow:1},
  center:{flex:1,alignItems:"center",justifyContent:"center",gap:10,backgroundColor:"#FFFFFF"},
  eyebrow:{fontSize:10,fontWeight:"900",letterSpacing:1.5,color:"#218B55",marginBottom:8},
  title:{fontSize:24,lineHeight:31,fontWeight:"900",color:"#17231B"},
  subtitle:{fontSize:13,lineHeight:20,color:"#7B877F",marginTop:7,marginBottom:18},
  accountCard:{borderWidth:1,borderColor:"#E5EBE6",borderRadius:18,padding:15,backgroundColor:"#FFFFFF"},
  accountTop:{flexDirection:"row",alignItems:"center",gap:10},
  githubIcon:{width:40,height:40,borderRadius:13,backgroundColor:"#17231B",alignItems:"center",justifyContent:"center"},
  githubIconText:{color:"#FFFFFF",fontSize:21},
  accountCopy:{flex:1},
  accountName:{fontSize:15,fontWeight:"900",color:"#17231B"},
  accountDescription:{fontSize:11,color:"#7B877F",marginTop:3},
  statusPill:{paddingHorizontal:8,paddingVertical:5,borderRadius:10,backgroundColor:"#EAF5ED"},
  statusText:{fontSize:8,fontWeight:"900",color:"#218B55",letterSpacing:.5},
  permissionCopy:{fontSize:12,lineHeight:18,color:"#758178",marginTop:14,marginBottom:14},
  connectButton:{height:46,borderRadius:13,backgroundColor:"#1F8C53",alignItems:"center",justifyContent:"center"},
  connectButtonText:{fontSize:13,fontWeight:"900",color:"#FFFFFF"},
  errorBox:{padding:12,borderRadius:12,backgroundColor:"#FFF1EF",marginTop:12},
  errorText:{fontSize:12,lineHeight:18,color:"#A33B32"},
  sectionHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:22,marginBottom:10},
  sectionTitle:{fontSize:15,fontWeight:"900",color:"#25372B"},
  refreshText:{fontSize:12,fontWeight:"800",color:"#218B55"},
  countText:{fontSize:12,fontWeight:"800",color:"#218B55"},
  loadingRow:{flexDirection:"row",alignItems:"center",gap:9,paddingVertical:12},
  muted:{fontSize:12,color:"#89958D"},
  emptyText:{fontSize:12,lineHeight:18,color:"#8A968E",paddingVertical:10},
  installationRow:{flexDirection:"row",alignItems:"center",padding:13,borderWidth:1,borderColor:"#E9EEEA",borderRadius:13,marginBottom:8},
  installationCopy:{flex:1},
  installationName:{fontSize:13,fontWeight:"800",color:"#25372B"},
  installationMeta:{fontSize:10,color:"#8A968E",marginTop:4},
  disconnectText:{fontSize:11,fontWeight:"800",color:"#B34B43"},
  repoCard:{padding:13,borderWidth:1,borderColor:"#E9EEEA",borderRadius:13,marginBottom:8},
  repoHeader:{flexDirection:"row",alignItems:"center",gap:8},
  repoName:{flex:1,fontSize:13,fontWeight:"800",color:"#25372B"},
  visibility:{fontSize:8,fontWeight:"900",color:"#87938A",letterSpacing:.6},
  repoMeta:{fontSize:10,color:"#8A968E",marginTop:6},
  repoPermission:{fontSize:10,fontWeight:"700",color:"#218B55",marginTop:6},
  notice:{padding:14,borderRadius:14,backgroundColor:"#F3F7F4",marginTop:18},
  noticeTitle:{fontSize:13,fontWeight:"900",color:"#25372B"},
  noticeText:{fontSize:11,lineHeight:17,color:"#718076",marginTop:6},
  signOutButton:{alignSelf:"center",padding:14,marginTop:12},
  signOutText:{fontSize:12,fontWeight:"800",color:"#6E7A71"}
});