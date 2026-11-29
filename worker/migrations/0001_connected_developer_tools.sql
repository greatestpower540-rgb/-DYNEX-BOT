-- DYNEX Connected Developer Tools
-- Stores only the GitHub App installation mapping. Short-lived installation
-- access tokens are minted on demand and are never stored in this database.

CREATE TABLE IF NOT EXISTS github_installations (
  user_id TEXT NOT NULL,
  installation_id INTEGER NOT NULL,
  account_login TEXT NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'User',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, installation_id)
);

CREATE INDEX IF NOT EXISTS idx_github_installations_user
  ON github_installations(user_id);