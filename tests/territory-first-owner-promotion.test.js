import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryAdministrationService } from "../bot/src/features/territories/administration-service.js";

function createHarness({ managers = [] } = {}) {
  const state = { ownerId: null, manager: false, member: true };
  const calls = { batches: [], firstMarker: [], prepared: [] };
  const DB = {
    prepare(sql) {
      const query = { sql: String(sql), values: [] };
      calls.prepared.push(query);
      return {
        bind(...values) {
          query.values = values;
          return {
            sql: query.sql,
            values: query.values,
            async first() {
              if (query.sql.includes("SELECT id,name,owner_telegram_id,owner_telegram_username,is_government")) {
                return { id: "city-1", name: "Test City", owner_telegram_id: state.ownerId, owner_telegram_username: null, is_government: 0 };
              }
              if (query.sql.includes("SELECT telegram_id,telegram_username,mc_nickname,status FROM users WHERE telegram_id=?")) {
                return { telegram_id: 42, telegram_username: "resident", mc_nickname: "ResidentMC", status: "verified" };
              }
              if (query.sql.includes("SELECT 1 FROM city_memberships")) return state.member ? { 1: 1 } : null;
              if (query.sql.includes("SELECT owner_telegram_id FROM territories")) return { owner_telegram_id: state.ownerId };
              if (query.sql.includes("SELECT 1 FROM territory_managers")) return state.manager ? { 1: 1 } : null;
              throw new Error("Unexpected first() SQL: " + query.sql);
            },
            async all() {
              if (query.sql.includes("account_deletion_locks")) return { results: [] };
              throw new Error("Unexpected all() SQL: " + query.sql);
            },
            async run() { return { meta: { changes: 1 } }; },
          };
        },
      };
    },
    async batch(statements) {
      calls.batches.push(statements);
      if (statements.some(statement => statement.sql.includes("UPDATE territories SET owner_telegram_id=?"))) {
        state.ownerId = 42;
        state.manager = true;
        state.member = false;
      }
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  const env = { DB };
  const service = createTerritoryAdministrationService({
    requireMainInspector: async () => ({ user: { id: 9000, username: "inspector" } }),
    requireUser: async () => ({ user: { id: 9000, username: "inspector" } }),
    ensureWorldTables: async () => {},
    ensureManagerChangeTables: async () => {},
    ensureApprovalSessionsTable: async () => {},
    isTerritoryManager: async () => false,
    getTerritoryManagerRows: async () => managers,
    applyManagerChange: async () => true,
    notifyTerritoryManagers: async () => {},
    telegram: async () => ({ response: { ok: true }, data: { ok: true } }),
    escapeHtml: value => String(value ?? ""),
    formatTelegramNickname: value => String(value ?? ""),
    normalizeUsername: value => String(value ?? "").replace(/^@+/, ""),
    json: (body, status = 200) => ({ body, status }),
    hideRecruitmentIfContactLost: async () => {},
    ensureFirstCityMarker: async (...args) => { calls.firstMarker.push(args); },
    evaluateAchievementsForTerritory: async () => {},
  });
  const request = body => new Request("https://voxygen.test/api/admin/territories/resident", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { service, env, state, calls, request };
}

test("promoting the first resident assigns the actual owner and ensures the first map marker", async () => {
  const h = createHarness();
  const result = await h.service.manageTerritoryResident(
    h.request({ territoryId: "city-1", action: "promote", telegramId: 42 }),
    h.env,
  );

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ok: true, action: "promote", telegramId: 42 });
  assert.equal(h.state.ownerId, 42);
  assert.equal(h.state.manager, true);
  assert.equal(h.state.member, false);
  assert.equal(h.calls.batches.length, 1);
  assert.equal(h.calls.batches[0].length, 3);
  assert.match(h.calls.batches[0][0].sql, /owner_telegram_id IS NULL/);
  assert.equal(h.calls.batches[0][0].values.length, 8);
  assert.doesNotMatch(h.calls.batches[0][0].sql, /NOT EXISTS\(SELECT 1 FROM territory_managers/);
  assert.deepEqual(h.calls.firstMarker, [[h.env, "city-1"]]);
});

test("main inspector selection assigns the first owner even when other manager rows already exist", async () => {
  const h = createHarness({ managers: [{ telegram_id: 17, role: "founder" }] });
  const result = await h.service.manageTerritoryResident(
    h.request({ territoryId: "city-1", action: "promote", telegramId: 42 }),
    h.env,
  );

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ok: true, action: "promote", telegramId: 42 });
  assert.equal(h.state.ownerId, 42);
  assert.equal(h.state.manager, true);
  assert.equal(h.state.member, false);
  assert.equal(h.calls.batches.length, 1);
  assert.equal(h.calls.batches[0].length, 3);
  assert.deepEqual(h.calls.firstMarker, [[h.env, "city-1"]]);
});
