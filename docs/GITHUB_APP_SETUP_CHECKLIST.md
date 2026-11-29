# DYNEX GitHub App Setup Checklist

This guide configures the GitHub App used by DYNEX Connected Developer Tools. Create the app under the GitHub account that owns or administers DYNEX. Do not send the generated private key to anyone or paste it into a chat.

## 1. Open GitHub App creation

Open this page while signed in to the intended GitHub account:

https://github.com/settings/apps/new

Use these values:

| GitHub App field | Value |
| --- | --- |
| GitHub App name | DYNEX BOT Developer Tools (if unavailable, add a short unique suffix) |
| Homepage URL | https://github.com/greatestpower540-rgb/-DYNEX-BOT |
| Callback URL | Leave blank; this integration uses GitHub App installation, not GitHub OAuth |
| Setup URL | https://dynex-bot-ai5dcf.destinychukwudi209.workers.dev/integrations/github/callback |
| Webhook | Uncheck Active |
| Where can this GitHub App be installed? | Any account |

The Setup URL is the installation callback. DYNEX starts the installation with a short-lived, one-time state value and checks it when GitHub returns the installation ID.

## 2. Set minimum repository permissions

Under Repository permissions, set:

- Metadata: Read-only (GitHub requires this).
- Contents: Read and write.
- Pull requests: Read and write.

Leave all other permissions at No access. In particular, do not grant Administration, Actions, Workflows, Secrets, or organization administration permissions.

Subscribe to no webhook events because webhooks are disabled for this first version.

Save the app.

## 3. Generate and protect the private key

On the new GitHub App settings page:

1. Copy the numeric App ID.
2. Note the app slug from its URL: https://github.com/apps/APP-SLUG.
3. Scroll to Private keys and choose Generate a private key.
4. Download the PEM file to a private, safe location.

Never commit the PEM file to GitHub, put it in the mobile app, or send it in this chat.

## 4. Cloudflare Worker configuration

In the Cloudflare dashboard, open the DYNEX Worker named `dynex-bot-ai5dcf` and add:

Worker variables:
- `GITHUB_APP_ID` — numeric App ID.
- `GITHUB_APP_SLUG` — app slug only, without the URL.
- `SUPABASE_URL` — `https://wnbbhetibfjovdoaonhq.supabase.co`.
- `SUPABASE_ANON_KEY` — the Supabase publishable/anon key.
- `DYNEX_APP_DEEP_LINK` — `dynexbot://integrations/github/connected`.

Worker secret:
- `GITHUB_APP_PRIVATE_KEY` — paste the full PEM contents into Cloudflare's secret field.

Do not put the private key in a normal variable, GitHub repository file, or Expo environment variable.

## 5. Cloudflare storage bindings

Create a D1 database and a KV namespace in the same Cloudflare account as the Worker. Bind them to the Worker using these exact binding names:

- D1 binding name: `DYNEX_DB`.
- KV binding name: `GITHUB_OAUTH_STATE`.

Apply `worker/migrations/0001_connected_developer_tools.sql` to that D1 database before testing the connection flow.

## 6. Test only after configuration

1. Deploy the Worker configuration only after reviewing it.
2. Sign in to DYNEX.
3. Open Connected Developer Tools and tap Connect GitHub.
4. GitHub should show the requested permissions and repository selection.
5. Select one non-production test repository first.
6. Return to DYNEX and confirm that the selected repository appears.
7. Test reading a harmless source file.
8. Only then test a draft pull request. Review its diff and checks manually. DYNEX must not merge or deploy.

## Values safe to report back

After creating the app, it is safe to share only:
- Numeric GitHub App ID.
- GitHub App slug.

Do not share the private key, client secret, access tokens, or recovery codes.
