const API_BASE = window.DYNEX_API_BASE || "https://dynex-bot-ai5dcf.destinychukwudi209.workers.dev";
const $ = (id) => document.getElementById(id);
const authPanel = $("authPanel"), dashboard = $("dashboard");
const supabaseClient = window.supabase?.createClient(
  window.DYNEX_SUPABASE_URL,
  window.DYNEX_SUPABASE_KEY,
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);
let currentKey = "";
let refreshing = false;

function message(id, text, good = false) {
  const node = $(id);
  if (!node) return;
  node.textContent = text;
  node.style.color = good ? "#a3ff45" : "#ff9c9c";
}
function showAuth() { authPanel.hidden = false; dashboard.hidden = true; }
function showDashboard() { authPanel.hidden = true; dashboard.hidden = false; }

async function api(path, options = {}) {
  const { data } = await supabaseClient.auth.getSession();
  const token = data?.session?.access_token;
  const response = await fetch(API_BASE + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(options.headers || {})
    }
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Request failed.");
  return result;
}

async function signIn(provider) {
  if (!supabaseClient) {
    message("authMessage", "Supabase sign-in could not initialize. Check the portal configuration.");
    return;
  }
  message("authMessage", "Opening " + (provider === "google" ? "Google" : "GitHub") + " sign-in…", true);
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider,
    options: { redirectTo: window.location.href.split("#")[0] }
  });
  if (error) message("authMessage", error.message);
}

async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    const { data } = await supabaseClient.auth.getSession();
    if (!data?.session) { showAuth(); return; }
    const me = await api("/developers/me");
    if (!me.authenticated) {
      await supabaseClient.auth.signOut();
      showAuth();
      return;
    }
    showDashboard();
    $("planValue").textContent = me.developer.plan.toUpperCase();
    $("usageValue").textContent = me.usage.requests.toLocaleString() + " / " + me.usage.limit.toLocaleString();
    $("keyCount").textContent = me.active_keys;
    $("connection").textContent = "Connected";
    await loadKeys();
  } catch (e) {
    $("connection").textContent = e.message;
    showAuth();
    message("authMessage", e.message);
  } finally {
    refreshing = false;
  }
}

async function loadKeys() {
  const data = await api("/developers/keys");
  const list = $("keysList");
  if (!data.keys.length) {
    list.innerHTML = '<p class="muted">You have not created an API key yet.</p>';
    return;
  }
  list.innerHTML = data.keys.map(() =>
    '<div class="key-row"><div><strong></strong><small></small><code></code></div><button type="button">Revoke</button></div>'
  ).join("");
  [...list.children].forEach((row, i) => {
    const key = data.keys[i];
    row.querySelector("strong").textContent = key.name;
    row.querySelector("small").textContent = key.status.toUpperCase() + " · Created " + new Date(key.created_at + "Z").toLocaleDateString();
    row.querySelector("code").textContent = key.key_prefix + "••••••••";
    const button = row.querySelector("button");
    button.disabled = key.status !== "active";
    button.addEventListener("click", async () => {
      if (!confirm("Revoke this API key? Applications using it will stop working.")) return;
      try {
        await api("/developers/keys/" + key.id, { method: "DELETE" });
        await loadKeys();
        await refreshStats();
      } catch (e) { alert(e.message); }
    });
  });
}

async function refreshStats() {
  const me = await api("/developers/me");
  $("keyCount").textContent = me.active_keys;
}

$("googleSignIn").addEventListener("click", () => signIn("google"));
$("githubSignIn").addEventListener("click", () => signIn("github"));

$("createKey").addEventListener("click", async () => {
  const name = prompt("Name this API key (e.g. My website):", "My project");
  if (name === null) return;
  try {
    const data = await api("/developers/keys", { method: "POST", body: JSON.stringify({ name }) });
    currentKey = data.key;
    $("newKeyValue").textContent = currentKey;
    $("newKey").hidden = false;
    await loadKeys();
    await refreshStats();
  } catch (e) { alert(e.message); }
});

$("copyKey").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(currentKey);
    $("copyKey").textContent = "Copied";
  } catch { $("copyKey").textContent = "Select and copy the key"; }
});

$("logout").addEventListener("click", async () => {
  await supabaseClient.auth.signOut();
  showAuth();
  message("authMessage", "You have signed out.", true);
});

$("connection").textContent = "Checking service…";
if (!supabaseClient) {
  showAuth();
  message("authMessage", "Supabase client could not load. Please refresh the page.");
} else {
  supabaseClient.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") refresh();
  });
  refresh();
}
