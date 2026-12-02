export async function ensureManagerChangeTables(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS account_deletion_locks (
    telegram_id INTEGER PRIMARY KEY,
    locked_at INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT 'managed_delete'
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS manager_change_requests (
    id TEXT PRIMARY KEY,
    territory_id TEXT NOT NULL,
    target_telegram_id INTEGER NOT NULL,
    initiator_telegram_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    required_votes INTEGER NOT NULL DEFAULT 1,
    voter_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    decided_at INTEGER,
    finalizing_at INTEGER
  )`).run();
  const columns=await env.DB.prepare(`PRAGMA table_info(manager_change_requests)`).all();
  if(!(columns.results||[]).some(column=>column.name==='finalizing_at')){
    try{await env.DB.prepare(`ALTER TABLE manager_change_requests ADD COLUMN finalizing_at INTEGER`).run()}
    catch(error){if(!/duplicate column/i.test(String(error)))throw error}
  }
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS manager_change_votes (
    request_id TEXT NOT NULL,
    voter_telegram_id INTEGER NOT NULL,
    approve INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (request_id,voter_telegram_id)
  )`).run();
  await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_manager_change_requests_deletion_lock_insert
    BEFORE INSERT ON manager_change_requests WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=NEW.target_telegram_id OR telegram_id=NEW.initiator_telegram_id)
    BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
  await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_manager_change_requests_deletion_lock_identity_update
    BEFORE UPDATE OF target_telegram_id,initiator_telegram_id ON manager_change_requests WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=OLD.target_telegram_id OR telegram_id=NEW.target_telegram_id OR telegram_id=OLD.initiator_telegram_id OR telegram_id=NEW.initiator_telegram_id)
    BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
  await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_manager_change_votes_deletion_lock_insert
    BEFORE INSERT ON manager_change_votes WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=NEW.voter_telegram_id)
    BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
  await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_manager_change_votes_deletion_lock_update
    BEFORE UPDATE ON manager_change_votes WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=OLD.voter_telegram_id OR telegram_id=NEW.voter_telegram_id)
    BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
}

export async function ensureApprovalSessionsTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS territory_approval_sessions (
      territory_id TEXT PRIMARY KEY,
      inspector_chat_id TEXT NOT NULL,
      step INTEGER NOT NULL DEFAULT 1,
      city_name TEXT NOT NULL DEFAULT '',
      owner TEXT NOT NULL DEFAULT '',
      x TEXT NOT NULL DEFAULT '',
      z TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    )
  `).run();
  // A chat can have only one active approval conversation. Keep the most recently
  // updated session before enforcing this invariant for all future writes.
  await env.DB.prepare(`DELETE FROM territory_approval_sessions AS older
    WHERE EXISTS (
      SELECT 1 FROM territory_approval_sessions AS newer
      WHERE newer.inspector_chat_id=older.inspector_chat_id
        AND (newer.updated_at>older.updated_at
          OR (newer.updated_at=older.updated_at AND newer.territory_id>older.territory_id))
    )`).run();
  await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_territory_approval_sessions_chat
    ON territory_approval_sessions(inspector_chat_id)`).run();
}

export async function ensureUserDirectoryTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS user_directory (
      id TEXT PRIMARY KEY,
      telegram_id INTEGER NOT NULL UNIQUE,
      telegram_username TEXT,
      mc_nickname TEXT NOT NULL DEFAULT '',
      auto_linked INTEGER NOT NULL DEFAULT 1,
      hidden INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `).run();
  const cols = await env.DB.prepare(`PRAGMA table_info(user_directory)`).all();
  const names = new Set((cols.results || []).map(r => r.name));
  if (!names.has('hidden')) {
    try { await env.DB.prepare(`ALTER TABLE user_directory ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0`).run(); } catch (e) { if (!String(e).toLowerCase().includes('duplicate column')) throw e; }
  }
}
