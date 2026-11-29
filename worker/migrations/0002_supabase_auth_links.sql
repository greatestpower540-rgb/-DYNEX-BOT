-- Shared Supabase Auth identity mapping for DYNEX BOT and Developer API.
-- Existing developer rows, API keys and usage history are retained.
CREATE TABLE IF NOT EXISTS developer_auth_links (
  supabase_user_id TEXT PRIMARY KEY,
  developer_id TEXT NOT NULL REFERENCES developers(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'oauth',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_developer_auth_links_developer
  ON developer_auth_links(developer_id);
