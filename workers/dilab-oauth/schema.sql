-- DI Lab @ PNU — Complete D1 Schema (CALENDAR_DB / dilab-calendar-db)
-- Verified against live Cloudflare D1 sqlite_master (10 tables + 9 indexes).
-- Apply to a fresh D1 database via:
--   npx wrangler d1 execute dilab-calendar-db --remote --file=workers/dilab-oauth/schema.sql

CREATE TABLE IF NOT EXISTS calendar_events (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  end_date TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general',
  time TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  presenters TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_cal_date ON calendar_events(date);

CREATE TABLE IF NOT EXISTS board_posts (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL DEFAULT 'suggestion',
  status TEXT NOT NULL DEFAULT 'open',
  pinned INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author_login TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_avatar TEXT NOT NULL DEFAULT '',
  upvotes_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_board_posts_created ON board_posts(pinned DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS board_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL,
  body TEXT NOT NULL,
  author_login TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_avatar TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_board_comments_post ON board_comments(post_id, created_at ASC);

CREATE TABLE IF NOT EXISTS board_notifications (
  id TEXT PRIMARY KEY,
  recipient_login TEXT NOT NULL,
  post_id TEXT NOT NULL,
  post_title TEXT NOT NULL,
  actor_login TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'resolved',
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_board_notif_recipient ON board_notifications (recipient_login, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS lab_sessions (
  token_hash TEXT PRIMARY KEY,
  user_login TEXT NOT NULL,
  user_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  is_maintainer INTEGER NOT NULL DEFAULT 0,
  is_owner INTEGER NOT NULL DEFAULT 0,
  role_checked_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lab_sessions_login ON lab_sessions (user_login);
CREATE INDEX IF NOT EXISTS idx_lab_sessions_expires ON lab_sessions (expires_at);

CREATE TABLE IF NOT EXISTS playground_likes (
  id TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_login TEXT NOT NULL,
  user_name TEXT NOT NULL DEFAULT '',
  notify_eve INTEGER NOT NULL DEFAULT 1,
  notify_morning INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions (user_login);

CREATE TABLE IF NOT EXISTS push_dispatch_log (
  slot_key TEXT PRIMARY KEY,
  sent_count INTEGER NOT NULL DEFAULT 0,
  dispatched_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS race_results (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  duration_sec REAL NOT NULL DEFAULT 30.0,
  rankings_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_race_results_created ON race_results(created_at DESC);

CREATE TABLE IF NOT EXISTS site_visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org TEXT NOT NULL DEFAULT '',
  asn INTEGER NOT NULL DEFAULT 0,
  country TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  route TEXT NOT NULL DEFAULT '',
  ref_tag TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '',
  visited_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_site_visits_at ON site_visits (visited_at DESC);
