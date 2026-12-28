export async function initializeEventsTables(env, ensureWorldTables) {
  await ensureWorldTables(env);
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    territory_id TEXT,
    place TEXT NOT NULL DEFAULT '',
    event_at INTEGER NOT NULL,
    coords TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    image_data TEXT,
    page_url TEXT,
    event_timezone TEXT NOT NULL DEFAULT 'UTC',
    created_by INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
  )`).run();
  const eventCols = await env.DB.prepare(`PRAGMA table_info(events)`).all();
  const eventColumnNames = new Set((eventCols.results || []).map(row => row.name));
  if (!eventColumnNames.has('event_timezone')) { try { await env.DB.prepare(`ALTER TABLE events ADD COLUMN event_timezone TEXT NOT NULL DEFAULT 'UTC'`).run(); } catch (error) { if (!String(error).toLowerCase().includes('duplicate column')) throw error; } }
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_events_active_date ON events(active,event_at)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_events_date_cleanup ON events(event_at)`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS event_reminders (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL,
    telegram_id INTEGER NOT NULL,
    lead_value INTEGER NOT NULL,
    lead_unit TEXT NOT NULL DEFAULT 'minutes',
    remind_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at INTEGER NOT NULL DEFAULT 0,
    claim_token TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    sent_at INTEGER,
    UNIQUE(event_id,telegram_id)
  )`).run();
  const reminderCols = await env.DB.prepare(`PRAGMA table_info(event_reminders)`).all();
  const reminderColumnNames = new Set((reminderCols.results || []).map(row => row.name));
  if (!reminderColumnNames.has('next_attempt_at')) {
    try { await env.DB.prepare(`ALTER TABLE event_reminders ADD COLUMN next_attempt_at INTEGER NOT NULL DEFAULT 0`).run(); }
    catch (error) { if (!String(error).toLowerCase().includes('duplicate column')) throw error; }
  }
  if (!reminderColumnNames.has('claim_token')) {
    try { await env.DB.prepare(`ALTER TABLE event_reminders ADD COLUMN claim_token TEXT`).run(); }
    catch (error) { if (!String(error).toLowerCase().includes('duplicate column')) throw error; }
  }
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_event_reminders_retry_due ON event_reminders(status,next_attempt_at,remind_at)`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS event_create_requests (
    telegram_id INTEGER NOT NULL,
    request_key TEXT NOT NULL,
    event_id TEXT NOT NULL,
    payload_hash TEXT,
    expires_at INTEGER,
    status TEXT NOT NULL DEFAULT 'processing',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY(telegram_id,request_key)
  )`).run();
  const requestCols = await env.DB.prepare(`PRAGMA table_info(event_create_requests)`).all();
  const requestColumnNames = new Set((requestCols.results || []).map(row => row.name));
  if (!requestColumnNames.has('payload_hash')) {
    try { await env.DB.prepare(`ALTER TABLE event_create_requests ADD COLUMN payload_hash TEXT`).run(); }
    catch (error) { if (!String(error).toLowerCase().includes('duplicate column')) throw error; }
  }
  if (!requestColumnNames.has('expires_at')) {
    try { await env.DB.prepare(`ALTER TABLE event_create_requests ADD COLUMN expires_at INTEGER`).run(); }
    catch (error) { if (!String(error).toLowerCase().includes('duplicate column')) throw error; }
  }
  // Older reservations predate the explicit expiry column. Give them a conservative
  // one-day retry horizon; new rows use the remaining lifetime of verified Telegram initData.
  await env.DB.prepare(`UPDATE event_create_requests SET expires_at=created_at+? WHERE expires_at IS NULL`)
    .bind(24 * 60 * 60 * 1000 + 60 * 1000).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_event_create_requests_created ON event_create_requests(created_at)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_event_create_requests_expires ON event_create_requests(expires_at)`).run();
  await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_events_deletion_lock_insert BEFORE INSERT ON events WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=NEW.created_by) BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
  // This guard changed from checking OLD + NEW creator IDs to checking NEW only,
  // so account cleanup can detach a retained event from a deleting creator. Apply
  // this DDL migration once per database, not on every cold Worker isolate.
  const eventCreatorGuardVersion = await env.DB.prepare(`
    SELECT value FROM voxygen_schema_meta
    WHERE key='event_creator_deletion_guard_version' LIMIT 1
  `).first();
  if (String(eventCreatorGuardVersion?.value || '') !== '1') {
    await env.DB.batch([
      env.DB.prepare(`DROP TRIGGER IF EXISTS guard_events_deletion_lock_update`),
      env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_events_deletion_lock_update
        BEFORE UPDATE ON events
        WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=NEW.created_by)
        BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`),
    ]);
    await env.DB.prepare(`INSERT INTO voxygen_schema_meta(key,value,updated_at)
      VALUES('event_creator_deletion_guard_version','1',?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`)
      .bind(Date.now()).run();
  }
  await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_event_reminders_deletion_lock_insert BEFORE INSERT ON event_reminders WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=NEW.telegram_id) BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
  await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_event_reminders_deletion_lock_update BEFORE UPDATE ON event_reminders WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=OLD.telegram_id OR telegram_id=NEW.telegram_id) BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
  await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_event_create_requests_deletion_lock_insert BEFORE INSERT ON event_create_requests WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=NEW.telegram_id) BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
  await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_event_create_requests_deletion_lock_update BEFORE UPDATE ON event_create_requests WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=OLD.telegram_id OR telegram_id=NEW.telegram_id) BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS bank_transactions (
    id TEXT PRIMARY KEY,
    update_id INTEGER NOT NULL UNIQUE,
    chat_id INTEGER NOT NULL,
    message_id INTEGER NOT NULL,
    actor_telegram_id INTEGER NOT NULL,
    target_telegram_id INTEGER,
    target_query TEXT NOT NULL,
    amount INTEGER NOT NULL,
    direction TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'processing',
    balance_after INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    note TEXT
  )`).run();
  await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_bank_transactions_deletion_lock_insert
    BEFORE INSERT ON bank_transactions WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=NEW.actor_telegram_id OR telegram_id=NEW.target_telegram_id)
    BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
}
