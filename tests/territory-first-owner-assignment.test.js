import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryAdministrationService } from "../bot/src/features/territories/administration-service.js";

function createHarness({ ownerId = null, member = true, manager = false, batchOwnerId = 42 } = {}) {
  const calls = { batches: [], markers: [], statements: [] };
  const state = { ownerId, member, manager };
  const target = { telegram_id: 42, telegram_username: "resident", mc_nickname: "FirstOwner", status: "verified" };
  const DB = {
    prepare(sql) {
      return {
        sql: String(sql),
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.statements.push({ method: "first", sql: this.sql, values: this.values });
          if (this.sql.includes("SELECT id,name,owner_telegram_id,owner_telegram_username,is_government FROM territories")) {
            return { id: "t-1", name: "Test City", owner_telegram_id: state.ownerId, owner_telegram_username: null, is_government: 0 };
          }
          if (this.sql.includes("SELECT telegram_id,telegram_username,mc_nickname,status FROM users")) return target;
          if (this.sql.includes("SELECT 1 FROM city_memberships")) return state.member ? { 1: 1 } : null;
          if (this.sql.includes("SELECT 1 FROM territory_managers")) return state.manager ? { 1: 1 } : null;
          if (this.sql.includes("SELECT owner_telegram_id FROM territories")) return { owner_telegram_id: state.ownerId };
          return null;
        },
        async all() {
          calls.statements.push({ method: "all", sql: this.sql, values: this.values });
          if (this.sql.includes("account_deletion_locks")) return { results: [] };
          return { results: [] };
        },
        async run() {
          calls.statements.push({ method: "run", sql: this.sql, values: this.values });
          if (this.sql.includes("UPDATE territories SET owner_telegram_id")) state.ownerId = Number(this.values[0]);
          return { meta: { changes: 1 } };
        },
      };
    },
    async batch(statements) {
      calls.batches.push(statements.map(item => ({ sql: item.sql, values: item.values })));
      state.manager = true;
      if (statements.some(item => item.sql.includes("UPDATE territories SET owner_telegram_id"))) state.ownerId = batchOwnerId;
      if (state.ownerId) state.member = false;
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  const service = createTerritoryAdministrationService({
    requireUser: async () => ({ user: { id: 1, username: "chief" } }),
    requireMainInspector: async () => ({ user: { id: 1, username: "chief" } }),
    ensureWorldTables: async () => {},
    ensureManagerChangeTables: async () => {},
    ensureApprovalSessionsTable: async () => {},
    isTerritoryManager: async () => false,
    getTerritoryManagerRows: async () => [],
    applyManagerChange: async () => false,
    notifyTerritoryManagers: async () => {},
    telegram: async () => ({ response: { ok: true }, data: { ok: true } }),
    escapeHtml: value => String(value ?? ""),
    formatTelegramNickname: value => String(value ?? ""),
    normalizeUsername: value => String(value ?? "").replace(/^@+/, ""),
    json: (body, status = 200) => ({ body, status }),
    hideRecruitmentIfContactLost: async () => {},
    ensureFirstCityMarker: async (...args) => { calls.markers.push(args); },
    evaluateAchievementsForTerritory: async () => {},
  });
  return { service, calls, state, env: { DB } };
}

async function promote(h) {
  return h.service.manageTerritoryResident(new Request("https://voxygen.test/api/admin/territories/resident", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ territoryId: "t-1", action: "promote", telegramId: 42 }),
  }), h.env);
}

test("main inspector promotion assigns the first resident as owner and initializes the territory marker", async () => {
  const h = createHarness();
  const result = await promote(h);

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ok: true, action: "promote", telegramId: 42 });
  assert.equal(h.state.ownerId, 42);
  assert.equal(h.state.manager, true);
  assert.equal(h.state.member, false);
  assert.equal(h.calls.batches.length, 1);
  assert.equal(h.calls.batches[0].length, 3);
  const ownerUpdate = h.calls.batches[0].find(statement => statement.sql.includes("UPDATE territories SET owner_telegram_id"));
  assert.ok(ownerUpdate);
  assert.deepEqual(ownerUpdate.values.slice(0, 5), [42, "resident", "FirstOwner", "t-1", "t-1"]);
  assert.match(ownerUpdate.sql, /COALESCE\(owner_telegram_id,0\)=0/);
  assert.match(ownerUpdate.sql, /EXISTS\(SELECT 1 FROM territory_managers/);
  assert.deepEqual(h.calls.markers, [[h.env, "t-1"]]);
});

test("promoting another manager does not overwrite an existing territory owner", async () => {
  const h = createHarness({ ownerId: 99 });
  const result = await promote(h);

  assert.equal(result.status, 200);
  assert.equal(h.state.ownerId, 99);
  assert.equal(h.calls.batches[0].length, 2);
  assert.equal(h.calls.batches[0].some(statement => statement.sql.includes("UPDATE territories SET owner_telegram_id")), false);
  assert.equal(h.calls.markers.length, 0);
});
