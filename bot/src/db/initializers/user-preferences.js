export function createUserPreferenceInitializer(ensureWorldTables) {
  const userPreferenceTablesInitCache = new WeakMap();
  async function ensureUserPreferenceTables(env) {
    await ensureWorldTables(env);
    let promise = userPreferenceTablesInitCache.get(env);
    if (!promise) {
      promise = (async () => {
        await env.DB.prepare(`CREATE TABLE IF NOT EXISTS user_preferences (
          telegram_id INTEGER PRIMARY KEY,
          default_theme TEXT NOT NULL DEFAULT 'vox',
          timezone TEXT NOT NULL DEFAULT 'UTC+3',
          all_notifications INTEGER NOT NULL DEFAULT 1,
          event_notifications INTEGER NOT NULL DEFAULT 0,
          map_zoom_percent INTEGER NOT NULL DEFAULT 88,
          profile_accordion_mode INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL DEFAULT 0
        )`).run();
        const preferenceColumns = await env.DB.prepare(`PRAGMA table_info(user_preferences)`).all();
        const preferenceColumnNames = new Set((preferenceColumns.results || []).map(column => column.name));
        // The table can predate the user timezone preference. CREATE TABLE IF NOT EXISTS
        // does not retrofit columns on existing installations, so migrate it in place.
        // Reconcile every column consumed by settings/event endpoints. CREATE TABLE IF
        // NOT EXISTS does not update an existing D1 table, so installations that
        // skipped an earlier migration otherwise fail with "no such column".
        const requiredPreferenceColumns = [
          ['default_theme', "TEXT NOT NULL DEFAULT 'vox'"],
          ['timezone', "TEXT NOT NULL DEFAULT 'UTC+3'"],
          ['all_notifications', 'INTEGER NOT NULL DEFAULT 1'],
          ['event_notifications', 'INTEGER NOT NULL DEFAULT 0'],
          ['map_zoom_percent', 'INTEGER NOT NULL DEFAULT 88'],
          ['profile_accordion_mode', 'INTEGER NOT NULL DEFAULT 0'],
          ['updated_at', 'INTEGER NOT NULL DEFAULT 0'],
          ['map_zoom_global_updated_at', 'INTEGER NOT NULL DEFAULT 0'],
          ['theme_global_updated_at', 'INTEGER NOT NULL DEFAULT 0'],
        ];
        for (const [column, definition] of requiredPreferenceColumns) {
          if (preferenceColumnNames.has(column)) continue;
          try {
            await env.DB.prepare(`ALTER TABLE user_preferences ADD COLUMN ${column} ${definition}`).run();
          } catch (error) {
            // Concurrent cold isolates may apply the same additive migration.
            if (!String(error).toLowerCase().includes('duplicate column')) throw error;
          }
        }
        // Keep the legacy default_map column in place when present. It is no longer
        // read or written; preserving it avoids a destructive migration.
        await env.DB.prepare(`CREATE TABLE IF NOT EXISTS territory_notification_preferences (
          telegram_id INTEGER NOT NULL,
          territory_id TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (telegram_id, territory_id)
        )`).run();
        await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_territory_notification_preferences_territory ON territory_notification_preferences(territory_id)`).run();
        await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_user_preferences_deletion_lock_insert BEFORE INSERT ON user_preferences WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=NEW.telegram_id) BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
        await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_user_preferences_deletion_lock_update BEFORE UPDATE ON user_preferences WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=OLD.telegram_id OR telegram_id=NEW.telegram_id) BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
        await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_territory_notification_preferences_deletion_lock_insert BEFORE INSERT ON territory_notification_preferences WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=NEW.telegram_id) BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
        await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS guard_territory_notification_preferences_deletion_lock_update BEFORE UPDATE ON territory_notification_preferences WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=OLD.telegram_id OR telegram_id=NEW.telegram_id) BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END`).run();
      })().catch(error => { userPreferenceTablesInitCache.delete(env); throw error; });
      userPreferenceTablesInitCache.set(env, promise);
    }
    return promise;
  }
  return ensureUserPreferenceTables;
}
