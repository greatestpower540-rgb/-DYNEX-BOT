const API_ROOT = "https://api.github.com";
const API_VERSION = "2022-11-28";
const JSON_HEADERS = {
  "Accept": "application/vnd.github+json",
  "X-GitHub-Api-Version": API_VERSION,
  "Content-Type": "application/json"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Cache-Control": "no-store"
    }
  });
}

function redirect(url) {
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store" } });
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function derLength(length) {
  if (length < 128) return new Uint8Array([length]);
  const bytes = [];
  let remaining = length;
  while (remaining > 0) {
    bytes.unshift(remaining & 255);
    remaining = Math.floor(remaining / 256);
  }
  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}

function concatBytes(...parts) {
  const size = parts.reduce((total, part) => total + part.length, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function wrapPkcs1AsPkcs8(pkcs1) {
  const algorithm = new Uint8Array([0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]);
  const octetString = concatBytes(new Uint8Array([0x04]), derLength(pkcs1.length), pkcs1);
  const body = concatBytes(new Uint8Array([0x02, 0x01, 0x00]), algorithm, octetString);
  return concatBytes(new Uint8Array([0x30]), derLength(body.length), body);
}

function pemBytes(pem) {
  const source = String(pem || "").replace(/\\n/g, "\n");
  const isPkcs1 = source.includes("BEGIN RSA PRIVATE KEY");
  const clean = source.replace(/-----BEGIN [A-Z ]+PRIVATE KEY-----|-----END [A-Z ]+PRIVATE KEY-----|\s/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return isPkcs1 ? wrapPkcs1AsPkcs8(bytes) : bytes;
}

async function createAppJwt(env) {
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_PRIVATE_KEY) {
    throw new Error("GitHub App credentials are not configured on the DYNEX server.");
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const payload = base64Url(new TextEncoder().encode(JSON.stringify({
    iat: now - 60,
    exp: now + 540,
    iss: String(env.GITHUB_APP_ID)
  })));
  const unsigned = header + "." + payload;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemBytes(env.GITHUB_APP_PRIVATE_KEY),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  return unsigned + "." + base64Url(new Uint8Array(signature));
}

async function githubRequest(path, token, options = {}) {
  const response = await fetch(API_ROOT + path, {
    ...options,
    headers: {
      ...JSON_HEADERS,
      "Authorization": "Bearer " + token,
      ...(options.headers || {})
    }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.message || "GitHub request failed.");
    error.status = response.status;
    throw error;
  }
  return payload;
}

async function requireDynexUser(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return { error: json({ error: "Sign in to DYNEX before connecting GitHub." }, 401) };
  }
  const response = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/user", {
    headers: {
      "apikey": env.SUPABASE_ANON_KEY,
      "Authorization": "Bearer " + match[1]
    }
  });
  if (!response.ok) return { error: json({ error: "Your DYNEX session is invalid or expired. Please sign in again." }, 401) };
  const user = await response.json().catch(() => null);
  if (!user?.id) return { error: json({ error: "Could not verify your DYNEX account." }, 401) };
  return { user, accessToken: match[1] };
}

function requireBindings(env) {
  if (!env.GITHUB_OAUTH_STATE || !env.DYNEX_DB) {
    return json({ error: "GitHub integration storage is not configured yet. The DYNEX administrator must finish the server setup." }, 503);
  }
  return null;
}

async function getInstallationToken(env, installationId) {
  const appJwt = await createAppJwt(env);
  const result = await githubRequest(
    "/app/installations/" + encodeURIComponent(String(installationId)) + "/access_tokens",
    appJwt,
    { method: "POST", body: "{}" }
  );
  if (!result.token) throw new Error("GitHub did not issue an installation token.");
  return result.token;
}

async function listUserInstallations(env, userId) {
  const result = await env.DYNEX_DB.prepare(
    "SELECT installation_id, account_login, account_type, created_at FROM github_installations WHERE user_id = ? ORDER BY created_at DESC"
  ).bind(userId).all();
  return result.results || [];
}

function validRepositoryName(value) {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(value || ""));
}

function validBranchName(value) {
  return /^[A-Za-z0-9._/-]{1,120}$/.test(String(value || "")) && !String(value).includes("..");
}

function isSensitiveRepositoryPath(path) {
  return /(^|\/)\.env($|[./])/i.test(path) ||
    /(^|\/)(\.npmrc|\.netrc|credentials?|secrets?|id_rsa|id_ed25519)(\.|\/|$)/i.test(path) ||
    /(^|\/)[^/]+\.(pem|p12|pfx|key)$/i.test(path) ||
    /(^|\/)\.git(\/|$)/i.test(path);
}

function validateReadPath(path) {
  const value = String(path || "");
  if (!value || value.startsWith("/") || value.includes("\\") ||
      value.split("/").some(part => !part || part === "." || part === "..") ||
      isSensitiveRepositoryPath(value)) {
    throw new Error("That file path is not available for DYNEX to read.");
  }
  return value;
}

async function findAuthorizedRepository(env, userId, repositoryName) {
  const installations = await listUserInstallations(env, userId);
  for (const installation of installations) {
    try {
      const token = await getInstallationToken(env, installation.installation_id);
      const data = await githubRequest("/installation/repositories?per_page=100", token);
      const repository = (data.repositories || []).find(item =>
        String(item.full_name || "").toLowerCase() === repositoryName.toLowerCase()
      );
      if (repository) return { token, installation, repository };
    } catch {}
  }
  return null;
}

function repositoryApiPath(repositoryName) {
  return "/repos/" + repositoryName.split("/").map(encodeURIComponent).join("/");
}

async function readRepositoryTree(request, env, url) {
  const bindingError = requireBindings(env);
  if (bindingError) return bindingError;
  const auth = await requireDynexUser(request, env);
  if (auth.error) return auth.error;
  const repositoryName = url.searchParams.get("repository_full_name") || "";
  if (!validRepositoryName(repositoryName)) return json({ error: "Choose a valid repository." }, 400);

  const access = await findAuthorizedRepository(env, auth.user.id, repositoryName);
  if (!access) return json({ error: "This repository is not included in a GitHub installation connected to your DYNEX account." }, 403);

  try {
    const branch = url.searchParams.get("branch") || access.repository.default_branch || "main";
    if (!validBranchName(branch)) return json({ error: "The branch name is invalid." }, 400);
    const repoPath = repositoryApiPath(access.repository.full_name);
    const ref = await githubRequest(repoPath + "/git/ref/heads/" + branch.split("/").map(encodeURIComponent).join("/"), access.token);
    const commit = await githubRequest(repoPath + "/git/commits/" + encodeURIComponent(ref.object.sha), access.token);
    const tree = await githubRequest(repoPath + "/git/trees/" + encodeURIComponent(commit.tree.sha) + "?recursive=1", access.token);
    const files = (tree.tree || [])
      .filter(item => item.type === "blob" && !isSensitiveRepositoryPath(item.path))
      .slice(0, 2000)
      .map(item => ({ path: item.path, size: item.size || 0 }));
    return json({
      repository: access.repository.full_name,
      branch,
      files,
      truncated: Boolean(tree.truncated) || (tree.tree || []).length > 2000
    });
  } catch (error) {
    return json({ error: error.message || "Could not read the repository file tree." }, error.status === 404 ? 404 : 502);
  }
}

async function readRepositoryFile(request, env, url) {
  const bindingError = requireBindings(env);
  if (bindingError) return bindingError;
  const auth = await requireDynexUser(request, env);
  if (auth.error) return auth.error;
  const repositoryName = url.searchParams.get("repository_full_name") || "";
  if (!validRepositoryName(repositoryName)) return json({ error: "Choose a valid repository." }, 400);

  let path;
  try { path = validateReadPath(url.searchParams.get("path")); }
  catch (error) { return json({ error: error.message }, 400); }

  const access = await findAuthorizedRepository(env, auth.user.id, repositoryName);
  if (!access) return json({ error: "This repository is not included in a GitHub installation connected to your DYNEX account." }, 403);

  try {
    const ref = url.searchParams.get("ref") || access.repository.default_branch || "main";
    if (!validBranchName(ref)) return json({ error: "The branch or commit reference is invalid." }, 400);
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const data = await githubRequest(
      repositoryApiPath(access.repository.full_name) + "/contents/" + encodedPath + "?ref=" + encodeURIComponent(ref),
      access.token
    );
    if (data.type !== "file" || !data.content || data.encoding !== "base64") {
      return json({ error: "DYNEX can read text files only." }, 415);
    }
    if (Number(data.size || 0) > 512_000) return json({ error: "This file is too large for the first DYNEX code-reading version." }, 413);
    const binary = atob(String(data.content).replace(/\s/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    let content;
    try { content = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
    catch { return json({ error: "This file is not UTF-8 text and cannot be read by this version." }, 415); }
    return json({ repository: access.repository.full_name, path, ref, content, size: data.size || bytes.length });
  } catch (error) {
    return json({ error: error.message || "Could not read this repository file." }, error.status === 404 ? 404 : 502);
  }
}

async function connect(request, env, url) {
  const bindingError = requireBindings(env);
  if (bindingError) return bindingError;
  const auth = await requireDynexUser(request, env);
  if (auth.error) return auth.error;
  if (!env.GITHUB_APP_SLUG) return json({ error: "The DYNEX GitHub App slug is not configured." }, 503);

  const stateBytes = crypto.getRandomValues(new Uint8Array(32));
  const state = base64Url(stateBytes);
  await env.GITHUB_OAUTH_STATE.put("github-install:" + state, JSON.stringify({
    user_id: auth.user.id,
    created_at: new Date().toISOString()
  }), { expirationTtl: 600 });

  const installUrl = "https://github.com/apps/" + encodeURIComponent(env.GITHUB_APP_SLUG) +
    "/installations/new?state=" + encodeURIComponent(state);
  return json({ authorization_url: installUrl, expires_in_seconds: 600 });
}

async function callback(request, env, url) {
  const bindingError = requireBindings(env);
  if (bindingError) return bindingError;
  const state = url.searchParams.get("state") || "";
  const installationId = url.searchParams.get("installation_id") || "";
  const setupAction = url.searchParams.get("setup_action") || "";
  if (!state || !installationId || !/^\d+$/.test(installationId) || setupAction !== "install") {
    return redirect((env.DYNEX_APP_DEEP_LINK || "dynexbot://integrations/github/connected") + "?status=cancelled");
  }

  const stateKey = "github-install:" + state;
  const saved = await env.GITHUB_OAUTH_STATE.get(stateKey);
  await env.GITHUB_OAUTH_STATE.delete(stateKey);
  if (!saved) return redirect((env.DYNEX_APP_DEEP_LINK || "dynexbot://integrations/github/connected") + "?status=expired");

  let stateData;
  try { stateData = JSON.parse(saved); } catch { stateData = null; }
  if (!stateData?.user_id) return json({ error: "GitHub connection state is invalid." }, 400);

  try {
    const appJwt = await createAppJwt(env);
    const installation = await githubRequest(
      "/app/installations/" + encodeURIComponent(installationId),
      appJwt
    );
    const accountLogin = installation.account?.login;
    const accountType = installation.account?.type || "User";
    if (!accountLogin) throw new Error("Could not identify the GitHub account.");

    await env.DYNEX_DB.prepare(
      "INSERT INTO github_installations (user_id, installation_id, account_login, account_type, created_at, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP) ON CONFLICT(user_id, installation_id) DO UPDATE SET account_login = excluded.account_login, account_type = excluded.account_type, updated_at = CURRENT_TIMESTAMP"
    ).bind(stateData.user_id, Number(installationId), accountLogin, accountType).run();

    const deepLink = new URL(env.DYNEX_APP_DEEP_LINK || "dynexbot://integrations/github/connected");
    deepLink.searchParams.set("status", "success");
    deepLink.searchParams.set("account", accountLogin);
    return redirect(deepLink.toString());
  } catch (error) {
    const deepLink = new URL(env.DYNEX_APP_DEEP_LINK || "dynexbot://integrations/github/connected");
    deepLink.searchParams.set("status", "error");
    deepLink.searchParams.set("message", error.message || "GitHub connection failed.");
    return redirect(deepLink.toString());
  }
}

async function status(request, env) {
  const bindingError = requireBindings(env);
  if (bindingError) return bindingError;
  const auth = await requireDynexUser(request, env);
  if (auth.error) return auth.error;
  const installations = await listUserInstallations(env, auth.user.id);
  return json({ connected: installations.length > 0, installations });
}

async function repositories(request, env) {
  const bindingError = requireBindings(env);
  if (bindingError) return bindingError;
  const auth = await requireDynexUser(request, env);
  if (auth.error) return auth.error;
  const installations = await listUserInstallations(env, auth.user.id);
  const allRepositories = [];
  for (const installation of installations) {
    try {
      const token = await getInstallationToken(env, installation.installation_id);
      const data = await githubRequest("/installation/repositories?per_page=100", token);
      for (const repo of data.repositories || []) {
        allRepositories.push({
          id: repo.id,
          full_name: repo.full_name,
          name: repo.name,
          private: Boolean(repo.private),
          default_branch: repo.default_branch,
          html_url: repo.html_url,
          permissions: repo.permissions || {},
          installation_id: installation.installation_id
        });
      }
    } catch (error) {
      return json({ error: "Could not load repositories from " + installation.account_login + ".", detail: error.message }, 502);
    }
  }
  return json({ repositories: allRepositories });
}

function validateChangeSet(changes) {
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > 30) {
    throw new Error("Provide between 1 and 30 file changes.");
  }
  const seen = new Set();
  let totalBytes = 0;
  const safe = [];
  for (const change of changes) {
    const path = String(change?.path || "");
    const content = change?.content;
    if (!path || path.startsWith("/") || path.includes("\\") || path.split("/").some(part => !part || part === "." || part === "..")) {
      throw new Error("A file path is invalid.");
    }
    if (/(^|\/)\.git(\/|$)|(^|\/)\.env($|\.)|(^|\/)(id_rsa|id_ed25519|.*\.pem)$/i.test(path)) {
      throw new Error("DYNEX will not write Git metadata, environment secrets, or private-key files.");
    }
    if (path.startsWith(".github/workflows/")) {
      throw new Error("Workflow files require a separate security review and cannot be changed by this endpoint.");
    }
    if (typeof content !== "string") throw new Error("Every file change must include text content.");
    const bytes = new TextEncoder().encode(content).length;
    if (bytes > 512_000) throw new Error("Each changed file must be 500 KB or smaller.");
    totalBytes += bytes;
    if (totalBytes > 2_000_000) throw new Error("The complete change set must be 2 MB or smaller.");
    if (seen.has(path)) throw new Error("The change set contains a duplicate file path.");
    seen.add(path);
    safe.push({ path, content });
  }
  return safe;
}

async function createPullRequest(request, env) {
  const bindingError = requireBindings(env);
  if (bindingError) return bindingError;
  const auth = await requireDynexUser(request, env);
  if (auth.error) return auth.error;

  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON request body." }, 400); }
  const repositoryName = String(body.repository_full_name || "");
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repositoryName)) {
    return json({ error: "Choose a valid repository." }, 400);
  }

  let changes;
  try { changes = validateChangeSet(body.changes); }
  catch (error) { return json({ error: error.message }, 400); }

  const installations = await listUserInstallations(env, auth.user.id);
  if (!installations.length) return json({ error: "Connect a GitHub account before creating a code change." }, 409);

  try {
    let token = null;
    let selectedInstallation = null;
    let repository = null;
    for (const installation of installations) {
      const candidateToken = await getInstallationToken(env, installation.installation_id);
      try {
        const list = await githubRequest("/installation/repositories?per_page=100", candidateToken);
        const found = (list.repositories || []).find(item => item.full_name.toLowerCase() === repositoryName.toLowerCase());
        if (found) {
          token = candidateToken;
          selectedInstallation = installation;
          repository = found;
          break;
        }
      } catch {}
    }
    if (!token || !selectedInstallation || !repository) {
      return json({ error: "That repository is not included in the GitHub App installation you authorized. Update the installation's selected repositories on GitHub." }, 403);
    }
    if (!repository.permissions?.push) {
      return json({ error: "DYNEX has read-only access to this repository. Grant Contents: read and write to the GitHub App." }, 403);
    }

    const repoPath = "/repos/" + repository.full_name.split("/").map(encodeURIComponent).join("/");
    const baseBranch = String(body.base_branch || repository.default_branch || "main");
    if (!/^[A-Za-z0-9._/-]{1,120}$/.test(baseBranch) || baseBranch.includes("..")) {
      return json({ error: "The base branch name is invalid." }, 400);
    }
    const baseRef = await githubRequest(repoPath + "/git/ref/heads/" + baseBranch.split("/").map(encodeURIComponent).join("/"), token);
    const baseSha = baseRef.object?.sha;
    if (!baseSha) throw new Error("Could not read the selected base branch.");

    const baseCommit = await githubRequest(repoPath + "/git/commits/" + encodeURIComponent(baseSha), token);
    const baseTreeSha = baseCommit.tree?.sha;
    if (!baseTreeSha) throw new Error("Could not read the base commit tree.");

    const tree = await githubRequest(repoPath + "/git/trees", token, {
      method: "POST",
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: changes.map(change => ({
          path: change.path,
          mode: "100644",
          type: "blob",
          content: change.content
        }))
      })
    });
    const commit = await githubRequest(repoPath + "/git/commits", token, {
      method: "POST",
      body: JSON.stringify({
        message: String(body.commit_message || body.title || "DYNEX: implement requested project changes").slice(0, 180),
        tree: tree.sha,
        parents: [baseSha]
      })
    });
    const branchName = "dynex-bot/" + Date.now() + "-" + base64Url(crypto.getRandomValues(new Uint8Array(5))).toLowerCase();
    await githubRequest(repoPath + "/git/refs", token, {
      method: "POST",
      body: JSON.stringify({ ref: "refs/heads/" + branchName, sha: commit.sha })
    });

    const pull = await githubRequest(repoPath + "/pulls", token, {
      method: "POST",
      body: JSON.stringify({
        title: String(body.title || "DYNEX code changes").slice(0, 240),
        head: branchName,
        base: baseBranch,
        body: String(body.body || "## Changes prepared by DYNEX\n\nThis pull request contains code changes requested by the repository owner.\n\nPlease review the diff and run the project's checks before merging. DYNEX does not merge or deploy automatically.").slice(0, 6000),
        draft: true
      })
    });

    return json({
      success: true,
      repository: repository.full_name,
      installation_account: selectedInstallation.account_login,
      branch: branchName,
      pull_request_number: pull.number,
      pull_request_url: pull.html_url,
      state: pull.state,
      draft: pull.draft
    }, 201);
  } catch (error) {
    return json({ error: error.message || "DYNEX could not prepare this pull request." }, error.status === 404 ? 404 : 502);
  }
}

async function disconnect(request, env, url) {
  const bindingError = requireBindings(env);
  if (bindingError) return bindingError;
  const auth = await requireDynexUser(request, env);
  if (auth.error) return auth.error;
  const installationId = url.searchParams.get("installation_id");
  if (!installationId || !/^\d+$/.test(installationId)) return json({ error: "A valid installation_id is required." }, 400);
  await env.DYNEX_DB.prepare(
    "DELETE FROM github_installations WHERE user_id = ? AND installation_id = ?"
  ).bind(auth.user.id, Number(installationId)).run();
  return json({ success: true, message: "DYNEX disconnected this GitHub installation. You can also uninstall the DYNEX GitHub App in your GitHub settings." });
}

export async function handleGithubIntegration(request, env) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/integrations/github")) return null;
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    }});
  }
  try {
    if (url.pathname === "/integrations/github/connect" && request.method === "POST") return await connect(request, env, url);
    if (url.pathname === "/integrations/github/callback" && request.method === "GET") return await callback(request, env, url);
    if (url.pathname === "/integrations/github/status" && request.method === "GET") return await status(request, env);
    if (url.pathname === "/integrations/github/repos" && request.method === "GET") return await repositories(request, env);
    if (url.pathname === "/integrations/github/tree" && request.method === "GET") return await readRepositoryTree(request, env, url);
    if (url.pathname === "/integrations/github/file" && request.method === "GET") return await readRepositoryFile(request, env, url);
    if (url.pathname === "/integrations/github/pull-requests" && request.method === "POST") return await createPullRequest(request, env);
    if (url.pathname === "/integrations/github" && request.method === "DELETE") return await disconnect(request, env, url);
    return json({ error: "GitHub integration endpoint not found." }, 404);
  } catch (error) {
    return json({ error: "GitHub integration request failed.", detail: error.message || "Unknown error." }, 500);
  }
}

export { validateChangeSet, validateReadPath };