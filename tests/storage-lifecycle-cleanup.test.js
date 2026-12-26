import test from "node:test";
import assert from "node:assert/strict";
import { createStorageLifecycleCleanupService } from "../bot/src/features/storage/lifecycle-cleanup-service.js";

test("storage cleanup deletes only expired workflow/configuration rows in bounded batches", async () => {
  const calls = [];
  const initialized = [];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      return {
        sql: statement,
        values: [],
        bind(...values) { this.values = values; return this; },
      };
    },
    async batch(statements) {
      calls.push(statements.map(statement => ({ sql: statement.sql, values: statement.values })));
      return [
        { meta: { changes: 2 } },
        { meta: { changes: 1 } },
        { meta: { changes: 3 } },
        { meta: { changes: 4 } },
        { meta: { changes: 5 } },
        { meta: { changes: 6 } },
      ];
    },
  };
  const cleanup = createStorageLifecycleCleanupService({
    ensureWorldTables: async () => initialized.push("world"),
    ensureApprovalSessionsTable: async () => initialized.push("approval"),
  });
  const now = Date.parse("2026-12-26T12:00:00Z");
  const result = await cleanup.cleanupExpiredStorageRows({ DB }, now);

  assert.deepEqual(initialized, ["world", "approval"]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 6);
  assert.deepEqual(result.deleted, {
    managerChangeVotes: 2,
    managerChangeRequests: 1,
    cityInvites: 3,
    approvalSessions: 4,
    expiredDiscounts: 5,
    visualDiscountOperations: 6,
  });
  assert.equal(result.total, 21);
  assert.deepEqual(result.cutoffs, {
    invitationsBefore: now - 30 * 24 * 60 * 60 * 1000,
    managerChangesBefore: now - 30 * 24 * 60 * 60 * 1000,
    approvalSessionsBefore: now - 24 * 60 * 60 * 1000,
    discountsAtOrBefore: now,
    visualDiscountOperationsBefore: now - 30 * 24 * 60 * 60 * 1000,
  });

  const [votes, requests, invites, sessions, discounts, discountOperations] = calls[0];
  assert.match(votes.sql, /^DELETE FROM manager_change_votes/);
  assert.match(votes.sql, /status NOT IN \('pending','finalizing'\)/);
  assert.match(votes.sql, /LIMIT 100/);
  assert.match(requests.sql, /^DELETE FROM manager_change_requests/);
  assert.match(requests.sql, /status NOT IN \('pending','finalizing'\)/);
  assert.match(invites.sql, /^DELETE FROM city_invites/);
  assert.match(invites.sql, /created_at<\?/);
  assert.match(sessions.sql, /^DELETE FROM territory_approval_sessions/);
  assert.match(sessions.sql, /updated_at<\?/);
  assert.match(discounts.sql, /^DELETE FROM customization_discounts/);
  assert.match(discounts.sql, /expires_at<=\?/);
  assert.match(discountOperations.sql, /^DELETE FROM visual_discount_operations/);
  assert.match(discountOperations.sql, /status='completed'/);
  assert.match(discountOperations.sql, /updated_at<\?/);
  assert.match(discountOperations.sql, /LIMIT 100/);
  assert.deepEqual(calls[0].map(statement => statement.values), [
    [now - 30 * 24 * 60 * 60 * 1000],
    [now - 30 * 24 * 60 * 60 * 1000],
    [now - 30 * 24 * 60 * 60 * 1000],
    [now - 24 * 60 * 60 * 1000],
    [now],
    [now - 30 * 24 * 60 * 60 * 1000],
  ]);
  assert.ok(calls[0].every(statement => /^DELETE FROM /.test(statement.sql)));
  assert.ok(calls[0].every(statement => !/financial_operations|bank_transactions|account_deletion_locks/.test(statement.sql)),
    "cleanup must not purge financial idempotency records or release deletion locks");
});

test("storage cleanup propagates D1 failure and does not report partial success", async () => {
  const calls = [];
  const error = new Error("simulated D1 batch failure");
  const DB = {
    prepare(sql) { return { sql: String(sql), values: [], bind(...values) { this.values = values; return this; } }; },
    async batch(statements) { calls.push(statements); throw error; },
  };
  const cleanup = createStorageLifecycleCleanupService({
    ensureWorldTables: async () => {},
    ensureApprovalSessionsTable: async () => {},
  });
  await assert.rejects(cleanup.cleanupExpiredStorageRows({ DB }, 100000000), error);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 6);
});


test("storage cleanup reuses initialized tables within one Worker isolate", async () => {
  let worldCalls = 0, approvalCalls = 0, batches = 0;
  const DB = {
    prepare(sql) { return { sql: String(sql), values: [], bind(...values) { this.values = values; return this; } }; },
    async batch() {
      batches += 1;
      return Array.from({ length: 6 }, () => ({ meta: { changes: 0 } }));
    },
  };
  const cleanup = createStorageLifecycleCleanupService({
    ensureWorldTables: async () => { worldCalls += 1; },
    ensureApprovalSessionsTable: async () => { approvalCalls += 1; },
  });
  const env = { DB };
  await cleanup.cleanupExpiredStorageRows(env, 100000000);
  await cleanup.cleanupExpiredStorageRows(env, 100000001);

  assert.equal(worldCalls, 1);
  assert.equal(approvalCalls, 1);
  assert.equal(batches, 2);
});
