import { initializeWorldTables } from './migrations/world-schema.js';
import { ensureManagerChangeTables, ensureApprovalSessionsTable, ensureUserDirectoryTable } from './initializers/account-and-territory.js';
import { createUserPreferenceInitializer } from './initializers/user-preferences.js';
import { createGlobalSettingsInitializer } from './initializers/global-settings.js';
import { initializeRecruitmentTable } from './migrations/recruitment-schema.js';
import { initializeMapSettingsTable } from './initializers/map-settings.js';
import { initializeEventsTables } from './initializers/events-schema.js';

export function createDatabaseInitialization({
  cleanupCustomizationCategories,
} = {}) {
  const userPreferenceTablesInitCache = new WeakMap();
  const globalSettingsInitCache = new WeakMap();

  const worldTableInitPromises = new WeakMap();

  async function ensureWorldTables(env) {
    const cached = worldTableInitPromises.get(env);
    if (cached) return cached;
    const promise = initializeWorldTables(env, {
      ensureManagerChangeTables,
      cleanupCustomizationCategories,
      ensureUserDirectoryTable,
    }).catch(error => {
      worldTableInitPromises.delete(env);
      throw error;
    });
    worldTableInitPromises.set(env, promise);
    return promise;
  }

  const ensureUserPreferenceTables = createUserPreferenceInitializer(ensureWorldTables);
  const ensureGlobalSettingsTable = createGlobalSettingsInitializer();

  const recruitmentTableInitPromises = new WeakMap();
  const mapSettingsTableInitPromises = new WeakMap();

  async function ensureRecruitmentTable(env) {
    const cached = recruitmentTableInitPromises.get(env);
    if (cached) return cached;
    const promise = initializeRecruitmentTable(env).catch(error => {
      recruitmentTableInitPromises.delete(env);
      throw error;
    });
    recruitmentTableInitPromises.set(env, promise);
    return promise;
  }

  async function ensureMapSettingsTable(env) {
    const cached = mapSettingsTableInitPromises.get(env);
    if (cached) return cached;
    const promise = initializeMapSettingsTable(env).catch(error => {
      mapSettingsTableInitPromises.delete(env);
      throw error;
    });
    mapSettingsTableInitPromises.set(env, promise);
    return promise;
  }

  const eventTablesInitPromises = new WeakMap();

  async function ensureEventsTables(env) {
    let promise = eventTablesInitPromises.get(env);
    if (!promise) {
      promise = initializeEventsTables(env, ensureWorldTables).catch(error => {
        eventTablesInitPromises.delete(env);
        throw error;
      });
      eventTablesInitPromises.set(env, promise);
    }
    return promise;
  }

  return {
    ensureWorldTables,
    ensureManagerChangeTables,
    ensureRecruitmentTable,
    ensureMapSettingsTable,
    ensureApprovalSessionsTable,
    ensureUserPreferenceTables,
    ensureGlobalSettingsTable,
    ensureUserDirectoryTable,
    ensureEventsTables,
  };
}
