import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryMembershipService } from "../bot/src/features/territories/membership-service.js";

function harness(overrides = {}) {
  const calls = { first: [], all: [], runs: [], batches: [], mainInspector: 0, telegram: [], cleanup: [], equipment: [], achievements: [] };
  const DB = {
    prepare(sql) {
      const query = { sql: String(sql), values: [] };
      return {
        sql: query.sql,
        values: query.values,
        bind(...values) {
          const bound = { sql: query.sql, values };
          return {
            sql: bound.sql,
            values: bound.values,
            async first() {
              calls.first.push(bound);
              if (bound.sql.includes("SELECT owner_telegram_id FROM territories")) return overrides.freshTerritory ?? { owner_telegram_id: null };
              if (bound.sql.includes("FROM territories")) return overrides.territory ?? { id: "city-1", name: "Test City", owner_telegram_id: 9001 };
              if (bound.sql.includes("FROM users")) return overrides.user ?? { telegram_id: 44, telegram_username: "player", mc_nickname: "Player", status: "verified" };
              if (bound.sql.includes("FROM city_memberships")) {
                calls.memberReads = (calls.memberReads || 0) + 1;
                return calls.memberReads === 1 ? (overrides.member ?? null) : (overrides.freshMember ?? null);
              }
              if (bound.sql.includes("FROM territory_managers")) return overrides.freshManager ?? null;
              return null;
            },
            async all() {
              calls.all.push(bound);
              if (bound.sql.includes("FROM users")) return { results: overrides.userMatches ?? [{ telegram_id: 44, telegram_username: "player", mc_nickname: "Player", status: "verified" }] };
              if (bound.sql.includes("account_deletion_locks")) return { results: overrides.locks ?? [] };
              if (bound.sql.includes("FROM city_memberships")) return { results: overrides.members ?? [] };
              return { results: [] };
            },
            async run() {
              calls.runs.push(bound);
              return { meta: { changes: overrides.changes ?? 1 } };
            },
          };
        },
      };
    },
    async batch(statements) {
      calls.batches.push(statements.map(statement => ({ sql: statement.sql, values: statement.values })));
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  const service = createTerritoryMembershipService({
    requireUser: async () => ({ user: { id: 5, username: "inspector" } }),
    requireMainInspector: async () => { calls.mainInspector += 1; return overrides.authError ? { error: overrides.authError } : { user: { id: 5, username: "inspector" } }; },
    ensureWorldTables: async () => {},
    json: (body, status = 200) => ({ body, status }),
    normalizeMcNickname: value => String(value ?? "").trim(),
    isTerritoryManager: async () => false,
    telegram: async (...args) => { calls.telegram.push(args); return { response: { ok: true }, data: { ok: true } }; },
    escapeHtml: value => String(value ?? ""),
    getTerritoryManagerRows: async () => overrides.managers ?? [{ telegram_id: 9001, mc_nickname: "Founder", role: "founder" }],
    skinUrlFromTexture: value => value ? "skin:" + value : null,
    notifyTerritoryManagersDirect: async () => {},
    formatTelegramNickname: value => String(value ?? ""),
    hideRecruitmentIfContactLost: async (...args) => { calls.cleanup.push(args); },
    reconcileTerritoryVisualEquipment: async (...args) => { calls.equipment.push(args); },
    evaluateAchievementsForTerritory: async (...args) => { calls.achievements.push(args); },
    ensureFirstCityMarker: async () => {},
  });
  const request = body => new Request("https://voxygen.test/api/admin/territories/roster", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { ...service, DB, calls, env: { DB }, request };
}

test("main inspector can load a city roster without belonging to the city", async () => {
  const h = harness({ members: [{ telegram_id: 44, mc_nickname: "Player", skin_texture_id: "texture" }] });
  const result = await h.getMainInspectorCityManagement({}, h.env, new URL("https://voxygen.test/api/admin/territories/management?territoryId=city-1"));
  assert.equal(result.body.ok, true);
  assert.equal(result.body.members[0].skin_url, "skin:texture");
  assert.equal(result.body.managers[0].telegram_id, 9001);
  assert.deepEqual(result.body.invites, []);
  assert.equal(h.calls.mainInspector, 1);
});

test("main inspector adds a resident by Telegram username without creating an invitation", async () => {
  const h = harness({ member: null, freshMember: { ok: 1 } });
  const result = await h.manageMainInspectorCityRoster(h.request({ territoryId: "city-1", action: "add_resident", identifier: "@player" }), h.env);
  assert.deepEqual(result.body, { ok: true, changed: true });
  const insert = h.calls.runs.find(query => query.sql.includes("INSERT OR IGNORE INTO city_memberships"));
  assert.ok(insert);
  assert.match(insert.sql, /status='verified'/);
  assert.match(insert.sql, /account_deletion_locks/);
  assert.equal(h.calls.runs.some(query => query.sql.includes("city_invites")), false);
  assert.equal(h.calls.telegram.length, 0);
});

test("main inspector promotes a resident directly without creating a manager vote", async () => {
  const h = harness({
    member: { telegram_id: 44 },
    managers: [{ telegram_id: 9001, mc_nickname: "Founder", role: "founder" }],
    freshManager: { ok: 1 },
    freshMember: null,
  });
  const result = await h.manageMainInspectorCityRoster(h.request({ territoryId: "city-1", action: "promote", telegramId: 44 }), h.env);
  assert.deepEqual(result.body, { ok: true, changed: true });
  assert.equal(h.calls.batches.length, 1);
  assert.match(h.calls.batches[0][0].sql, /INSERT OR IGNORE INTO territory_managers/);
  assert.match(h.calls.batches[0][1].sql, /DELETE FROM city_memberships/);
  assert.equal(h.calls.runs.some(query => query.sql.includes("manager_change_requests")), false);
  assert.equal(h.calls.telegram.length, 0);
});

test("main inspector demotes a manager directly and removes manager-vote workflow", async () => {
  const h = harness({
    member: null,
    managers: [{ telegram_id: 9001, mc_nickname: "Founder" }, { telegram_id: 44, mc_nickname: "Player" }],
    freshMember: { ok: 1 },
  });
  const result = await h.manageMainInspectorCityRoster(h.request({ territoryId: "city-1", action: "demote", telegramId: 44 }), h.env);
  assert.deepEqual(result.body, { ok: true, changed: true });
  assert.equal(h.calls.batches.length, 1);
  assert.match(h.calls.batches[0][0].sql, /INSERT OR IGNORE INTO city_memberships/);
  assert.match(h.calls.batches[0][1].sql, /DELETE FROM territory_managers/);
  assert.equal(h.calls.runs.some(query => query.sql.includes("manager_change_requests")), false);
  assert.equal(h.calls.telegram.length, 0);
});

test("main inspector can demote the last founder and leave the city without an owner", async () => {
  const h = harness({
    territory: { id: "city-1", name: "Test City", owner_telegram_id: 44 },
    managers: [{ telegram_id: 44, mc_nickname: "Player" }],
    freshMember: { ok: 1 },
    freshTerritory: { owner_telegram_id: null },
  });
  const result = await h.manageMainInspectorCityRoster(h.request({ territoryId: "city-1", action: "demote", telegramId: 44 }), h.env);
  assert.deepEqual(result.body, { ok: true, changed: true });
  const clearOwner = h.calls.runs.find(query => query.sql.includes("UPDATE territories SET owner_telegram_id=NULL"));
  assert.ok(clearOwner);
  assert.match(clearOwner.sql, /owner_telegram_username='',owner_input=''/);
  assert.equal(h.calls.runs.some(query => query.sql.includes("INSERT OR IGNORE INTO city_memberships")), true);
  assert.equal(h.calls.telegram.length, 0);
});

test("main inspector can remove the last founder and leave the city without an owner", async () => {
  const h = harness({
    territory: { id: "city-1", name: "Test City", owner_telegram_id: 44 },
    managers: [{ telegram_id: 44, mc_nickname: "Player" }],
    freshMember: null,
    freshTerritory: { owner_telegram_id: null },
  });
  const result = await h.manageMainInspectorCityRoster(h.request({ territoryId: "city-1", action: "remove", telegramId: 44 }), h.env);
  assert.deepEqual(result.body, { ok: true, changed: true });
  const clearOwner = h.calls.runs.find(query => query.sql.includes("UPDATE territories SET owner_telegram_id=NULL"));
  assert.ok(clearOwner);
  assert.match(clearOwner.sql, /owner_telegram_username='',owner_input=''/);
  assert.equal(h.calls.runs.some(query => query.sql.includes("DELETE FROM city_memberships WHERE territory_id=? AND telegram_id=?")), true);
  assert.equal(h.calls.telegram.length, 0);
});

test("main inspector authorization fails closed before roster reads or writes", async () => {
  const h = harness({ authError: { status: 403, body: "forbidden" } });
  const result = await h.manageMainInspectorCityRoster(h.request({ territoryId: "city-1", action: "add_resident", identifier: "player" }), h.env);
  assert.deepEqual(result, { status: 403, body: "forbidden" });
  assert.equal(h.calls.first.length, 0);
  assert.equal(h.calls.runs.length, 0);
});
