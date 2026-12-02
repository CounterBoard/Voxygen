export function createGlobalSettingsInitializer() {
  const globalSettingsInitCache = new WeakMap();
  async function ensureGlobalSettingsTable(env) {
    let promise = globalSettingsInitCache.get(env);
    if (!promise) {
      promise = env.DB.batch([
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS theme_access_settings (
          theme_id TEXT PRIMARY KEY,
          visibility TEXT NOT NULL DEFAULT 'public',
          usernames_json TEXT NOT NULL DEFAULT '[]',
          updated_at INTEGER NOT NULL DEFAULT 0,
          updated_by INTEGER NOT NULL DEFAULT 0
        )`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS global_setting_overrides (
          setting_key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          expires_at INTEGER,
          updated_at INTEGER NOT NULL,
          updated_by INTEGER NOT NULL
        )`)
      ]).catch(error => {
        globalSettingsInitCache.delete(env);
        throw error;
      });
      globalSettingsInitCache.set(env, promise);
    }
    return promise;
  }
  return ensureGlobalSettingsTable;
}
