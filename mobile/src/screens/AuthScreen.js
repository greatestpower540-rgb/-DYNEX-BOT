import React, { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { supabase } from "../lib/supabase";

WebBrowser.maybeCompleteAuthSession();

export default function AuthScreen({ onSignedIn }) {
  const [busyProvider, setBusyProvider] = useState("");

  const signIn = async (provider) => {
    if (!supabase || busyProvider) return;
    setBusyProvider(provider);
    try {
      const redirectTo = Linking.createURL("auth/callback", { scheme: "dynexbot" });
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          ...(provider === "github" ? { scopes: "read:user user:email" } : {})
        }
      });
      if (error) throw error;
      if (!data?.url) throw new Error("The sign-in link could not be created.");

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== "success" || !result.url) return;

      const { data: sessionData, error: exchangeError } = await supabase.auth.exchangeCodeForSession(result.url);
      if (exchangeError) throw exchangeError;
      if (!sessionData.session) throw new Error("DYNEX could not finish signing you in.");
      onSignedIn?.(sessionData.session);
    } catch (error) {
      Alert.alert("Sign-in failed", error?.message || "Please try again.");
    } finally {
      setBusyProvider("");
    }
  };

  if (!supabase) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Sign in to DYNEX</Text>
        <Text style={styles.copy}>Account sign-in needs the Supabase URL and publishable/anon key in the mobile build environment. Your normal DYNEX chat remains available.</Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>DYNEX ACCOUNT</Text>
      <Text style={styles.title}>Connect your developer workspace</Text>
      <Text style={styles.copy}>Sign in first. Then you can authorize the DYNEX GitHub App to access only the repositories you choose.</Text>
      <Pressable style={styles.googleButton} onPress={() => signIn("google")} disabled={Boolean(busyProvider)}>
        {busyProvider === "google" ? <ActivityIndicator color="#1D2B22" /> : <Text style={styles.googleMark}>G</Text>}
        <Text style={styles.googleText}>Continue with Google</Text>
      </Pressable>
      <Pressable style={styles.githubButton} onPress={() => signIn("github")} disabled={Boolean(busyProvider)}>
        {busyProvider === "github" ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.githubMark}>●</Text>}
        <Text style={styles.githubText}>Continue with GitHub</Text>
      </Pressable>
      <Text style={styles.footnote}>Google and GitHub are the only DYNEX sign-in options.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card:{flex:1,justifyContent:"center",padding:22},
  eyebrow:{fontSize:10,fontWeight:"900",letterSpacing:1.5,color:"#218B55",marginBottom:10},
  title:{fontSize:24,lineHeight:31,fontWeight:"900",color:"#17231B"},
  copy:{fontSize:14,lineHeight:21,color:"#6D7B71",marginTop:10,marginBottom:24},
  googleButton:{height:52,borderRadius:14,borderWidth:1,borderColor:"#DDE5DE",backgroundColor:"#FFFFFF",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:12,marginBottom:11},
  googleMark:{fontSize:20,fontWeight:"900",color:"#4285F4"},
  googleText:{fontSize:14,fontWeight:"800",color:"#26372C"},
  githubButton:{height:52,borderRadius:14,backgroundColor:"#17231B",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:12},
  githubMark:{fontSize:19,fontWeight:"900",color:"#FFFFFF"},
  githubText:{fontSize:14,fontWeight:"800",color:"#FFFFFF"},
  footnote:{fontSize:11,lineHeight:17,color:"#9AA39D",textAlign:"center",marginTop:18}
});