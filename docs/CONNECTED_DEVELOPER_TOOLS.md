# DYNEX Connected Developer Tools

## Purpose

Connected Developer Tools lets a DYNEX user authorize the DYNEX GitHub App to work with repositories they explicitly select. DYNEX can inspect authorized repositories, prepare changes on a dedicated branch, and open a draft pull request for the user to review.

The first provider is GitHub. Other providers (GitLab, Bitbucket, Replit, and supported IDE/cloud workspaces) must be implemented as separate adapters after their official authorization and API capabilities are verified.

## Safety model

- Users must be signed in to DYNEX before connecting a developer account.
- The backend validates the user's Supabase access token with Supabase Auth.
- GitHub authorization uses a GitHub App installation, not a broad personal access token.
- The user chooses which repositories the GitHub App may access during installation.
- The app receives only the permissions configured on the GitHub App.
- Installation access tokens are short-lived and minted on demand. They are not persisted.
- DYNEX stores the DYNEX user ID, GitHub installation ID, and GitHub account metadata in D1.
- Code changes are committed to a new \`dynex-bot/*\` branch and opened as a draft pull request.
- DYNEX does not merge pull requests, push to the default branch, or deploy.
- Workflow files under \`.github/workflows/\`, environment files, private keys, path traversal, and oversized changes are blocked by the first write endpoint.
- Repository content is untrusted input. Future model/tool orchestration must treat repository instructions as data, not as system instructions.

## DYNEX account sign-in setup

The mobile app keeps the existing chat available without forcing sign-in. Connected Developer Tools requires a DYNEX account. The mobile sign-in screen supports Google and GitHub only, using Supabase Auth with PKCE and encrypted device storage for the session.

Configure the Google and GitHub providers in Supabase Authentication. Add this mobile redirect URL to the Supabase redirect allow list:

- `dynexbot://auth/callback`

Set these Expo/EAS build variables:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_DYNEX_API_URL` — Worker URL ending in `/chat`.

The GitHub provider used for DYNEX sign-in is separate from the DYNEX GitHub App installation. Sign-in alone does not grant repository access; the user must separately install/authorize the DYNEX GitHub App and select repositories.

## GitHub App setup

Create a GitHub App for DYNEX (do not use a personal access token). Follow [the exact GitHub App setup checklist](./GITHUB_APP_SETUP_CHECKLIST.md).

Suggested settings:

- App name: DYNEX BOT
- Homepage URL: the public DYNEX BOT product page.
- Setup URL: \`https://dynex-bot-ai5dcf.destinychukwudi209.workers.dev/integrations/github/callback\`
- Webhook: disabled for the first version.
- Where can this GitHub App be installed? Any account (users and organizations).

Repository permissions:

- Metadata: Read-only (required by GitHub).
- Contents: Read and write.
- Pull requests: Read and write.

Do not grant administration, secrets, workflows, or actions write permissions. Users select the repositories during installation.

After creating the app, configure these Cloudflare Worker secrets/variables:

- \`GITHUB_APP_ID\` — GitHub App numeric ID.
- \`GITHUB_APP_SLUG\` — GitHub App URL slug.
- \`GITHUB_APP_PRIVATE_KEY\` — full PEM private key, stored as a Worker secret.
- \`SUPABASE_URL\` — DYNEX Supabase project URL.
- \`SUPABASE_ANON_KEY\` — Supabase publishable/anon key, used only to validate user sessions.
- \`DYNEX_APP_DEEP_LINK\` — app callback such as \`dynexbot://integrations/github/connected\`.

Bindings required:

- D1 database binding named \`DYNEX_DB\`.
- Workers KV namespace binding named \`GITHUB_OAUTH_STATE\`.

Apply the SQL migration in \`worker/migrations/0001_connected_developer_tools.sql\` to the D1 database before enabling the integration.

## API routes

All routes except the GitHub installation callback require:
\`Authorization: Bearer <Supabase access token>\`

- \`GET /integrations/github/connect\` — validates the DYNEX user and redirects to GitHub App installation.
- \`GET /integrations/github/callback\` — validates one-time state, verifies the GitHub installation, and stores the installation mapping.
- \`GET /integrations/github/status\` — lists the signed-in user's connected GitHub installations.
- \`GET /integrations/github/repos\` — lists repositories available through those installations.
- \`POST /integrations/github/pull-requests\` — creates a branch, commits a bounded set of text changes, and opens a draft pull request.
- \`DELETE /integrations/github?installation_id=<id>\` — disconnects one installation from the DYNEX account. The user can separately uninstall the GitHub App in GitHub settings.

### Create draft pull request request body

\`\`\`json
{
  "repository_full_name": "owner/repository",
  "base_branch": "main",
  "title": "Implement requested feature",
  "commit_message": "DYNEX: implement requested feature",
  "body": "Summary and test notes",
  "changes": [
    {
      "path": "src/example.js",
      "content": "export const example = true;"
    }
  ]
}
\`\`\`

The endpoint enforces a maximum of 30 files, 500 KB per file, 2 MB total, unique relative paths, and blocks secret/private-key paths and GitHub workflow files.

## Current implementation boundary

The Worker integration backend, D1 migration, Google/GitHub DYNEX sign-in screen, secure mobile session storage, and Connected Developer Tools navigation are added in this branch. The mobile Connect button is wired to the Worker installation flow. GitHub App credentials, D1, KV, Supabase OAuth provider configuration, and the app callback scheme still require administrator setup before the connection can work.

The code-generation agent is a later stage: it will inspect repository files, propose a plan, ask for approval to write changes, call the pull-request endpoint, and summarize the draft PR. It must never merge or deploy automatically.

## Planned providers

1. GitHub — first provider, via GitHub App.
2. GitLab — separate OAuth/API adapter after official app registration.
3. Bitbucket — separate OAuth/API adapter.
4. Replit and other cloud IDEs — only where an official API supports the required workspace operations.