import test from "node:test";
import assert from "node:assert/strict";
import { createManagerChangeService } from "../bot/src/features/territories/manager-change-service.js";

function createHarness({
  territory = { id: "t-1", name: "Test City", owner_telegram_id: 100 },
  targetId = 42,
  state = { manager: false, member: true, ownerId: 100 },
  nextOwner = { telegram_id: 7, telegram_username: "next", mc_nickname: "NextOwner" },
  nextOwnerManager = true,
  nextManager = null,
  batchTransition = null,
} = {}) {
  const calls = {
    prepared: [], batches: [], telegram: [], managerNotifications: [],
    recruitmentCleanup: [], achievementEvaluations: [], firstCityMarkers: [],
  };
  const DB = {
    prepare(sql) {
      return {
        bind(...values) {
          const statement = { sql: String(sql), values };
          calls.prepared.push(statement);
          return {
            statement,
            async first() {
              if (statement.sql.includes("SELECT id,name,owner_telegram_id FROM territories")) return territory;
              if (statement.sql.includes("SELECT telegram_id FROM territory_managers WHERE territory_id=? AND telegram_id<>?")) {
                return nextManager ? { telegram_id: nextManager } : null;
              }
              if (statement.sql.includes("SELECT telegram_id,telegram_username,mc_nickname FROM users")) return nextOwner;
              if (statement.sql.includes("SELECT owner_telegram_id FROM territories")) return { owner_telegram_id: state.ownerId };
              if (statement.sql.includes("SELECT 1 FROM territory_managers")) {
                const queriedId = Number(statement.values[1]);
                if (queriedId === Number(targetId)) return state.manager ? { 1: 1 } : null;
                return nextOwnerManager ? { 1: 1 } : null;
              }
              if (statement.sql.includes("SELECT 1 FROM city_memberships")) return state.member ? { 1: 1 } : null;
              throw new Error("Unexpected first() SQL: " + statement.sql);
            },
          };
        },
      };
    },
    async batch(statements) {
      calls.batches.push(statements.map(item => item.statement));
      if (batchTransition === "promote") {
        state.manager = true;
        state.member = false;
      } else if (batchTransition === "promote-ownerless") {
        state.manager = true;
        state.member = false;
        state.ownerId = Number(targetId);
      } else if (batchTransition === "demote" || batchTransition === "owner-demote") {
        state.manager = false;
        state.member = true;
        if (batchTransition === "owner-demote") state.ownerId = Number(nextOwner?.telegram_id || 0);
      }
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  const service = createManagerChangeService({
    telegram: async (...args) => { calls.telegram.push(args); },
    escapeHtml: value => String(value ?? ""),
    hideRecruitmentIfContactLost: async (...args) => { calls.recruitmentCleanup.push(args); },
    notifyTerritoryManagers: async (...args) => { calls.managerNotifications.push(args); },
    evaluateAchievementsForTerritory: async (...args) => { calls.achievementEvaluations.push(args); },
    ensureFirstCityMarker: async (...args) => { calls.firstCityMarkers.push(args); },
  });
  return { ...service, DB, calls, env: { DB }, targetId };
}

test("manager change rejects missing approved territories and unsupported actions", async () => {
  const missing = createHarness({ territory: null });
  assert.equal(await missing.applyManagerChange(missing.env, {
    territoryId: "t-1", targetId: 42, action: "promote",
  }), false);
  assert.equal(missing.calls.batches.length, 0);

  const invalidAction = createHarness();
  assert.equal(await invalidAction.applyManagerChange(invalidAction.env, {
    territoryId: "t-1", targetId: 42, action: "transfer",
  }), false);
  assert.equal(invalidAction.calls.batches.length, 0);
});

test("promotion retries are idempotent when the target is already a manager", async () => {
  const h = createHarness({ state: { manager: true, member: false, ownerId: 100 } });

  const changed = await h.applyManagerChange(h.env, {
    territoryId: "t-1", targetId: 42, action: "promote", initiatorId: 9,
  });

  assert.equal(changed, true);
  assert.equal(h.calls.batches.length, 0);
  assert.equal(h.calls.telegram.length, 0);
  assert.equal(h.calls.managerNotifications.length, 0);
  assert.equal(h.calls.achievementEvaluations.length, 0);
});

test("promotion uses guarded batch statements and verifies the resulting manager/member state", async () => {
  const h = createHarness({ batchTransition: "promote" });

  const changed = await h.applyManagerChange(h.env, {
    territoryId: "t-1", targetId: 42, action: "promote", initiatorId: 9,
  });

  assert.equal(changed, true);
  assert.equal(h.calls.batches.length, 1);
  assert.equal(h.calls.batches[0].length, 2);
  const insert = h.calls.batches[0].find(statement => statement.sql.includes("INSERT OR IGNORE INTO territory_managers"));
  assert.match(insert.sql, /EXISTS\(SELECT 1 FROM city_memberships/);
  assert.match(insert.sql, /EXISTS\(SELECT 1 FROM users WHERE telegram_id=\? AND status='verified'/);
  assert.match(insert.sql, /trim\(COALESCE\(mc_nickname,''\)\)<>''/);
  assert.equal(insert.values[1], 42);
  assert.match(insert.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.deepEqual(insert.values.slice(-4), ["t-1", 9, 9, 9]);
  assert.equal(h.calls.telegram.length, 1);
  assert.equal(h.calls.managerNotifications.length, 1);
  assert.equal(h.calls.achievementEvaluations.length, 1);
  assert.equal(h.calls.recruitmentCleanup.length, 0);
});

test("promotion does not create a manager when the target is no longer a member", async () => {
  const h = createHarness({ state: { manager: false, member: false, ownerId: 100 } });

  const changed = await h.applyManagerChange(h.env, {
    territoryId: "t-1", targetId: 42, action: "promote", initiatorId: 9,
  });

  assert.equal(changed, false);
  assert.equal(h.calls.batches.length, 0);
  assert.equal(h.calls.managerNotifications.length, 0);
});

test("demotion restores membership and performs recruitment and achievement follow-up", async () => {
  const h = createHarness({
    state: { manager: true, member: false, ownerId: 100 },
    batchTransition: "demote",
  });

  const changed = await h.applyManagerChange(h.env, {
    territoryId: "t-1", targetId: 42, action: "demote", initiatorId: 9,
  });

  assert.equal(changed, true);
  assert.equal(h.calls.batches.length, 1);
  assert.equal(h.calls.batches[0].length, 2);
  assert.match(h.calls.batches[0][0].sql, /INSERT OR IGNORE INTO city_memberships/);
  assert.match(h.calls.batches[0][1].sql, /DELETE FROM territory_managers/);
  assert.deepEqual(h.calls.recruitmentCleanup, [[h.env, "t-1", 42]]);
  assert.equal(h.calls.managerNotifications.length, 1);
  assert.equal(h.calls.achievementEvaluations.length, 1);
});

test("demoting the owner atomically hands ownership to a verified manager", async () => {
  const h = createHarness({
    territory: { id: "t-1", name: "Test City", owner_telegram_id: 42 },
    state: { manager: true, member: false, ownerId: 42 },
    nextOwner: { telegram_id: 7, telegram_username: "next", mc_nickname: "NextOwner" },
    nextOwnerManager: true,
    batchTransition: "owner-demote",
  });

  const changed = await h.applyManagerChange(h.env, {
    territoryId: "t-1", targetId: 42, action: "demote", initiatorId: 7,
  });

  assert.equal(changed, true);
  assert.equal(h.calls.batches.length, 1);
  assert.equal(h.calls.batches[0].length, 3);
  const ownerUpdate = h.calls.batches[0][0];
  const restoreResident = h.calls.batches[0][2];
  assert.match(ownerUpdate.sql, /UPDATE territories SET owner_telegram_id=/);
  assert.match(restoreResident.sql, /INSERT OR IGNORE INTO city_memberships/);
  assert.deepEqual(restoreResident.values.slice(0, 2), [42, "t-1"]);
  assert.match(ownerUpdate.sql, /owner_telegram_id=\?/);
  assert.match(ownerUpdate.sql, /EXISTS\(SELECT 1 FROM territory_managers/);
  assert.deepEqual(ownerUpdate.values.slice(0, 3), [7, "next", "NextOwner"]);
  assert.equal(h.calls.recruitmentCleanup.length, 1);
  assert.equal(h.calls.managerNotifications.length, 1);
  assert.equal(h.calls.achievementEvaluations.length, 1);
});

test("a concurrent role change that fails post-write verification returns false without side effects", async () => {
  const h = createHarness({ batchTransition: null });

  const changed = await h.applyManagerChange(h.env, {
    territoryId: "t-1", targetId: 42, action: "promote", initiatorId: 9,
  });

  assert.equal(changed, false);
  assert.equal(h.calls.batches.length, 1);
  assert.equal(h.calls.telegram.length, 0);
  assert.equal(h.calls.managerNotifications.length, 0);
  assert.equal(h.calls.achievementEvaluations.length, 0);
});



test("promotion statements revalidate the initiator as current founder or manager", async () => {
  const h = createHarness({ batchTransition: "promote" });
  await h.applyManagerChange(h.env, {
    territoryId: "t-1", targetId: 42, action: "promote", initiatorId: 9,
  });
  const insert = h.calls.batches[0][0];
  const membershipDelete = h.calls.batches[0][1];
  for (const statement of [insert, membershipDelete]) {
    assert.match(statement.sql, /t.owner_telegram_id=\? OR EXISTS\(SELECT 1 FROM territory_managers tm/);
    assert.match(statement.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
    assert.deepEqual(statement.values.slice(-4), ["t-1", 9, 9, 9]);
  }
});

test("non-owner demotion statements revalidate the initiator as current founder or manager", async () => {
  const h = createHarness({
    state: { manager: true, member: false, ownerId: 100 },
    batchTransition: "demote",
  });
  await h.applyManagerChange(h.env, {
    territoryId: "t-1", targetId: 42, action: "demote", initiatorId: 9,
  });
  for (const statement of h.calls.batches[0]) {
    assert.match(statement.sql, /t.owner_telegram_id=\? OR EXISTS\(SELECT 1 FROM territory_managers tm/);
    assert.match(statement.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
    assert.deepEqual(statement.values.slice(-4), ["t-1", 9, 9, 9]);
  }
});

test("owner demotion revalidates the initiator within the owner update", async () => {
  const h = createHarness({
    territory: { id: "t-1", name: "Test City", owner_telegram_id: 42 },
    state: { manager: true, member: false, ownerId: 42 },
    nextOwner: { telegram_id: 7, telegram_username: "next", mc_nickname: "NextOwner" },
    nextOwnerManager: true,
    batchTransition: "owner-demote",
  });
  await h.applyManagerChange(h.env, {
    territoryId: "t-1", targetId: 42, action: "demote", initiatorId: 7,
  });
  const update = h.calls.batches[0][0];
  assert.match(update.sql, /owner_telegram_id=\? OR EXISTS\(SELECT 1 FROM territory_managers WHERE territory_id=\? AND telegram_id=\?\)/);
  assert.match(update.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.deepEqual(update.values.slice(-4), [7, 7, "t-1", 7]);
});


test("first manager promotion atomically assigns territory ownership and initializes the city marker", async () => {
  const h = createHarness({
    territory: { id: "t-1", name: "Test City", owner_telegram_id: null },
    state: { manager: false, member: true, ownerId: null },
    nextOwner: { telegram_id: 42, telegram_username: "resident", mc_nickname: "FirstOwner" },
    batchTransition: "promote-ownerless",
  });

  const changed = await h.applyManagerChange(h.env, {
    territoryId: "t-1", targetId: 42, action: "promote", initiatorId: 9,
  });

  assert.equal(changed, true);
  assert.equal(h.calls.batches.length, 1);
  assert.equal(h.calls.batches[0].length, 3);
  const ownerUpdate = h.calls.batches[0].find(statement => statement.sql.includes("UPDATE territories SET owner_telegram_id"));
  assert.ok(ownerUpdate);
  assert.deepEqual(ownerUpdate.values.slice(0, 5), [42, "resident", "FirstOwner", "t-1", "t-1"]);
  assert.match(ownerUpdate.sql, /COALESCE\(owner_telegram_id,0\)=0/);
  assert.match(ownerUpdate.sql, /EXISTS\(SELECT 1 FROM territory_managers/);
  assert.equal(h.calls.firstCityMarkers.length, 1);
  assert.deepEqual(h.calls.firstCityMarkers[0], [h.env, "t-1"]);
});
