import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryApprovalService } from "../bot/src/features/territories/approval-service.js";

function harness() {
  const calls = { roleLookups: [], telegram: [], sql: [] };
  const DB = {
    prepare(sql) {
      const statement = {
        sql: String(sql),
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (this.sql.includes("territory_approval_sessions")) return { territory_id: "city-approval-1", city_name: "New City", owner: "@owner" };
          if (this.sql.includes("SELECT telegram_id,telegram_username FROM users")) return { telegram_id: 2002, telegram_username: "owner" };
          return null;
        },
        async run() {
          calls.sql.push({ sql: this.sql, values: this.values });
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
  const service = createTerritoryApprovalService({
    ensureWorldTables: async () => {},
    ensureApprovalSessionsTable: async () => {},
    normalizeUsername: value => String(value || "").replace(/^@+/, ""),
    parseTwoCoordinates: () => ({ x: 10, z: 20 }),
    isValidWorldCoordinate: () => true,
    visualHasTag: () => false,
    evaluateAchievementsForTerritory: async () => {},
    formatCoordinatePair: () => "X 10 / Z 20",
    getRoleByTelegramId: async (...args) => {
      calls.roleLookups.push(args);
      return args[2] === "chief" ? "main_inspector" : "user";
    },
    telegram: async (...args) => { calls.telegram.push(args); },
    json: (body, status = 200) => ({ body, status }),
  });
  return { ...service, DB, calls, env: { DB } };
}

test("territory approval callback passes the Telegram username to main-inspector resolution", async () => {
  const h = harness();
  const result = await h.handleTerritoryCallback(h.env, {
    id: "callback-1",
    data: "territory_no:city-1",
    from: { id: 1001, username: "chief" },
    message: { chat: { id: 9001 }, message_id: 17 },
  });

  assert.deepEqual(result.body, { ok: true });
  assert.deepEqual(h.calls.roleLookups[0], [h.env, 1001, "chief"]);
  assert.match(h.calls.sql[0].sql, /UPDATE territories SET status = 'rejected'/);
  assert.deepEqual(h.calls.sql[0].values, ["city-1"]);
  assert.match(h.calls.sql[1].sql, /DELETE FROM territory_approval_sessions WHERE territory_id=\?/);
  assert.deepEqual(h.calls.sql[1].values, ["city-1"]);
});

test("territory approval callback does not grant main-inspector access without the configured username", async () => {
  const h = harness();
  const result = await h.handleTerritoryCallback(h.env, {
    id: "callback-2",
    data: "territory_no:city-1",
    from: { id: 1001 },
    message: { chat: { id: 9001 }, message_id: 18 },
  });

  assert.deepEqual(result.body, { ok: true });
  assert.equal(h.calls.sql.length, 0);
  assert.deepEqual(h.calls.roleLookups[0], [h.env, 1001, ""]);
});

test("final territory approval excludes a founder whose account deletion starts after username lookup", async () => {
  const h = harness();
  const result = await h.handleTerritoryApprovalStep(h.env, {
    chat: { id: 9001 },
    text: "New City\n@owner\n10 20",
  });

  assert.equal(result, true);
  const approval = h.calls.sql.find(call => call.sql.includes("UPDATE territories"));
  assert.ok(approval);
  assert.ok(approval.sql.includes("NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)"));
  assert.equal(approval.values.at(-1), 2002);
});
