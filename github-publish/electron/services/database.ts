import Database from 'better-sqlite3'
import path from 'node:path'
import { app } from 'electron'

let db: Database.Database

/**
 * Initialize and migrate the SQLite database.
 * All application data is stored 100% locally.
 */
export function initDatabase(): Database.Database {
  const dbPath = path.join(app.getPath('userData'), 'wasender.db')
  db = new Database(dbPath)

  // Performance tuning
  db.pragma('journal_mode = WAL')
  db.pragma('synchronous = NORMAL')
  db.pragma('temp_store = MEMORY')
  db.pragma('mmap_size = 30000000000') // Use memory mapping
  db.pragma('busy_timeout = 5000')     // Multi-threaded access timeout
  db.pragma('foreign_keys = ON')

  runMigrations(db)
  return db
}

export function getDb(): Database.Database {
  return db
}

function runMigrations(db: Database.Database) {
  db.exec(`
    -- Accounts table: stores WhatsApp session configs
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT,
      status TEXT DEFAULT 'disconnected',
      proxy_type TEXT,   -- 'socks5' | 'http' | null
      proxy_host TEXT,
      proxy_port INTEGER,
      proxy_user TEXT,
      proxy_pass TEXT,
      session_data TEXT, -- AES-256-GCM encrypted Baileys creds JSON
      avatar TEXT,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch())
    );

    -- Messages table
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      jid TEXT NOT NULL,
      from_me INTEGER NOT NULL DEFAULT 0,
      sender_jid TEXT,
      push_name TEXT,
      message_type TEXT DEFAULT 'text',
      body TEXT,
      media_url TEXT,
      quoted_id TEXT,
      status TEXT DEFAULT 'sent',
      timestamp INTEGER NOT NULL,
      raw_json TEXT,
      PRIMARY KEY (id, account_id),
      FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
    );

    -- Chats (conversation heads)
    CREATE TABLE IF NOT EXISTS chats (
      jid TEXT NOT NULL,
      account_id TEXT NOT NULL,
      name TEXT,
      unread_count INTEGER DEFAULT 0,
      last_message_id TEXT,
      last_message_body TEXT,
      last_message_ts INTEGER,
      is_group INTEGER DEFAULT 0,
      pinned INTEGER DEFAULT 0,
      archived INTEGER DEFAULT 0,
      PRIMARY KEY (jid, account_id),
      FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_aliases (
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      alias_jid TEXT NOT NULL,
      phone_jid TEXT NOT NULL,
      PRIMARY KEY (account_id, alias_jid)
    );

    -- Contacts / CRM
    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      notes TEXT,
      label_id TEXT,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch())
    );

    -- Contact labels
    CREATE TABLE IF NOT EXISTS labels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT DEFAULT '#00d158'
    );

    -- Bulk campaigns
    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT DEFAULT 'draft',  -- draft | running | paused | completed
      account_ids TEXT NOT NULL,    -- JSON array of account IDs (rotation order)
      contact_ids TEXT,             -- JSON array of contact IDs
      phone_numbers TEXT,           -- JSON array of raw numbers (if no contacts used)
      recipients TEXT,              -- JSON array of uploaded phone and name pairs
      template_id TEXT,
      message_body TEXT NOT NULL,
      delay_min INTEGER DEFAULT 3,  -- seconds
      delay_max INTEGER DEFAULT 8,
      daily_cap INTEGER DEFAULT 200,
      sent_today INTEGER DEFAULT 0,
      total_sent INTEGER DEFAULT 0,
      total_failed INTEGER DEFAULT 0,
      scheduled_at INTEGER,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch())
    );

    -- Message templates
    CREATE TABLE IF NOT EXISTS campaign_opt_outs (
      identity TEXT PRIMARY KEY,
      phone TEXT,
      opted_out_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_campaign_opt_out_phone ON campaign_opt_outs(phone);

    CREATE TABLE IF NOT EXISTS templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      body TEXT NOT NULL,
      variables TEXT,  -- JSON array of variable names e.g. ["name","phone"]
      created_at INTEGER DEFAULT (unixepoch())
    );

    -- Campaign log (per-message send results)
    CREATE TABLE IF NOT EXISTS campaign_logs (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      phone TEXT NOT NULL,
      recipient_name TEXT,
      status TEXT DEFAULT 'pending',  -- pending | sent | failed
      error TEXT,
      sent_at INTEGER,
      attempt_started_ms INTEGER,
      attempt_finished_ms INTEGER,
      next_delay_ms INTEGER,
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
    );

    -- Scraped Leads
    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      category TEXT,
      source TEXT,
      status TEXT DEFAULT 'pending',
      city TEXT,
      address TEXT,
      website TEXT,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch())
    );

    -- Chatbot flows
    CREATE TABLE IF NOT EXISTS flows (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      is_active INTEGER DEFAULT 0,
      account_ids TEXT DEFAULT '[]',  -- JSON array of bound account IDs
      nodes TEXT DEFAULT '[]',         -- JSON flow node graph
      edges TEXT DEFAULT '[]',         -- JSON flow edges
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch())
    );

    -- Flow execution logs
    CREATE TABLE IF NOT EXISTS flow_logs (
      id TEXT PRIMARY KEY,
      flow_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      contact_jid TEXT NOT NULL,
      trigger_message TEXT,
      current_node_id TEXT,
      state TEXT DEFAULT '{}',       -- JSON: per-contact flow state
      completed INTEGER DEFAULT 0,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch()),
      FOREIGN KEY (flow_id) REFERENCES flows(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS flow_waiting_replies (
      flow_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      contact_key TEXT NOT NULL,
      log_id TEXT NOT NULL UNIQUE REFERENCES flow_logs(id) ON DELETE CASCADE,
      state TEXT NOT NULL,
      PRIMARY KEY (flow_id, account_id, contact_key)
    );

    -- App settings (k/v store)
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    -- App lock
    CREATE TABLE IF NOT EXISTS app_lock (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER DEFAULT 0,
      pin_hash TEXT,   -- PBKDF2-SHA256 hash of PIN (100k iterations)
      pin_salt TEXT
    );

    -- Insert default app_lock row
    INSERT OR IGNORE INTO app_lock (id, enabled) VALUES (1, 0);
    
    -- Performance Indexes
    CREATE INDEX IF NOT EXISTS idx_campaign_logs_status ON campaign_logs(campaign_id, status);
    CREATE INDEX IF NOT EXISTS idx_campaign_logs_phone ON campaign_logs(phone);
    CREATE INDEX IF NOT EXISTS idx_messages_jid ON messages(jid);
    CREATE INDEX IF NOT EXISTS idx_messages_account ON messages(account_id);
    CREATE INDEX IF NOT EXISTS idx_chats_account ON chats(account_id);
  `)

  // Safe patch migrations for tables that were already defined previously
  const leadColumns = db.pragma('table_info(leads)') as { name: string }[]
  for (const [name, type] of [['email', 'TEXT'], ['follow_up_status', "TEXT NOT NULL DEFAULT 'New'"], ['follow_up_date', 'TEXT'], ['notes', "TEXT NOT NULL DEFAULT ''"]]) {
    if (!leadColumns.some(column => column.name === name)) db.exec(`ALTER TABLE leads ADD COLUMN ${name} ${type}`)
  }
  const campaignColumns = db.pragma('table_info(campaigns)') as { name: string }[]
  if (!campaignColumns.some(column => column.name === 'recipients')) db.exec('ALTER TABLE campaigns ADD COLUMN recipients TEXT')
  const logColumns = db.pragma('table_info(campaign_logs)') as { name: string }[]
  for (const [name, type] of [
    ['recipient_name', 'TEXT'],
    ['attempt_started_ms', 'INTEGER'],
    ['attempt_finished_ms', 'INTEGER'],
    ['next_delay_ms', 'INTEGER'],
  ]) {
    if (!logColumns.some(column => column.name === name)) db.exec(`ALTER TABLE campaign_logs ADD COLUMN ${name} ${type}`)
  }
}
