-- Santhoshi Matha Store - Cloudflare D1 Schema
-- Run with:
--   npx wrangler d1 execute santhoshi-matha-store --remote --file=cloudflare/schema.sql

-- Single admin account only: id is locked to 1 and username is locked to 'Smstoreadmin'.
CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  username TEXT NOT NULL UNIQUE CHECK (username = 'Smstoreadmin'),
  email TEXT NOT NULL DEFAULT 'santhoshimathastore@gmail.com',
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_reset_otps (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL CHECK (username = 'Smstoreadmin'),
  otp_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL CHECK (username = 'Smstoreadmin'),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  attempt_key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  username TEXT NOT NULL UNIQUE CHECK (username = 'Smstoreadmin'),
  display_name TEXT NOT NULL DEFAULT 'Store Admin',
  role_title TEXT NOT NULL DEFAULT 'Administrator',
  email TEXT NOT NULL DEFAULT 'santhoshimathastore@gmail.com',
  phone TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price REAL NOT NULL CHECK (price >= 0),
  unit TEXT NOT NULL,
  stock_quantity INTEGER NOT NULL CHECK (stock_quantity >= 0),
  availability TEXT NOT NULL CHECK (availability IN ('Available', 'Out of Stock', 'Temporarily Unavailable')),
  image_url TEXT,
  image_urls_json TEXT NOT NULL DEFAULT '[]',
  offer_active INTEGER NOT NULL DEFAULT 0,
  offer_price REAL,
  offer_label TEXT,
  offer_ends_at TEXT,
  published_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_drafts (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('create', 'update', 'delete')),
  payload_json TEXT NOT NULL,
  product_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'published', 'cancelled'))
);

CREATE TABLE IF NOT EXISTS product_history (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  draft_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('create', 'update', 'delete')),
  before_json TEXT,
  after_json TEXT,
  published_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_images (
  key TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
CREATE INDEX IF NOT EXISTS idx_products_category_name ON products(category, name);
CREATE INDEX IF NOT EXISTS idx_products_offer_active ON products(offer_active, offer_ends_at);
CREATE INDEX IF NOT EXISTS idx_drafts_status ON product_drafts(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_history_published ON product_history(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON admin_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_otps_created ON password_reset_otps(created_at DESC);
