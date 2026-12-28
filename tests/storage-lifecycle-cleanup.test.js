import test from "node:test";
import assert from "node:assert/strict";
import { createStorageLifecycleCleanupService } from "../bot/src/features/storage/lifecycle-cleanup-service.js";

test("scheduled expiry removes only expired discounts and Telegram deduplication rows", async () => {
  const calls = [];
  const initialized = [];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      return { sql: statement, values: [], bind(...values) { this.values = values; return this; } };
    },
    async batch(statements) {
      calls.push(statements.map(statement => ({ sql: statement.sql, values: statement.values })));
      return [{ meta: { changes: 5 } }, { meta: { changes: 6 } }, { meta: { changes: 7 } }];
    },
  };
  const cleanup = createStorageLifecycleCleanupService({
    ensureWorldTables: async () => initialized.push("world"),
    ensureEventsTables: async () => initialized.push("events"),
  });
  const now = Date.parse("2026-12-26T12:00:00Z");
  const result = await cleanup.cleanupExpiredStorageRows({ DB }, now);

  assert.deepEqual(initialized, ["world", "events"]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 3);
  assert.deepEqual(result.deleted, { expiredDiscounts: 5, visualDiscountOperations: 6, eventCreateRequests: 7 });
  assert.equal(result.total, 18);
  assert.deepEqual(result.cutoffs, {
    discountsAtOrBefore: now,
    visualDiscountOperationsBefore: now - 24 * 60 * 60 * 1000,
    eventCreateRequestsAtOrBefore: now,
    processingEventRequestsBefore: now - 5 * 60 * 1000,
  });

  const [discounts, discountOperations, eventRequests] = calls[0];
  assert.match(discounts.sql, /^DELETE FROM customization_discounts/);
  assert.match(discounts.sql, /expires_at<=\?/);
  assert.match(discountOperations.sql, /^DELETE FROM visual_discount_operations/);
  assert.match(discountOperations.sql, /status='completed'/);
  assert.match(discountOperations.sql, /created_at<\?/);
  assert.match(eventRequests.sql, /^DELETE FROM event_create_requests/);
  assert.match(eventRequests.sql, /expires_at<=\?/);\n  assert.match(eventRequests.sql, /status='completed' OR updated_at<\?/);
  assert.deepEqual(calls[0].map(statement => statement.values), [
    [now], [now - 24 * 60 * 60 * 1000], [now, now - 5 * 60 * 1000],
  ]);
  assert.ok(calls[0].every(statement => /^DELETE FROM /.test(statement.sql)));
  assert.ok(calls[0].every(statement => !/manager_change_requests|manager_change_votes|territory_approval_sessions|financial_operations|bank_transactions|account_deletion_locks/.test(statement.sql)),
    "scheduled expiry must not purge active workflow state, financial records or deletion locks");
});

test("scheduled expiry propagates D1 failure and does not report partial success", async () => {
  const calls = [];
  const error = new Error("simulated D1 batch failure");
  const DB = {
    prepare(sql) { return { sql: String(sql), values: [], bind(...values) { this.values = values; return this; } }; },
    async batch(statements) { calls.push(statements); throw error; },
  };
  const cleanup = createStorageLifecycleCleanupService({ ensureWorldTables: async () => {}, ensureEventsTables: async () => {} });
  await assert.rejects(cleanup.cleanupExpiredStorageRows({ DB }, 100000000), error);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 3);
});

test("scheduled expiry reuses world schema initialization within one Worker isolate", async () => {
  let worldCalls = 0, batches = 0;
  const DB = {
    prepare(sql) { return { sql: String(sql), values: [], bind(...values) { this.values = values; return this; } }; },
    async batch() { batches += 1; return Array.from({ length: 3 }, () => ({ meta: { changes: 0 } })); },
  };
  const cleanup = createStorageLifecycleCleanupService({
    ensureWorldTables: async () => { worldCalls += 1; },
    ensureEventsTables: async () => { worldCalls += 10; },
  });
  const env = { DB };
  await cleanup.cleanupExpiredStorageRows(env, 100000000);
  await cleanup.cleanupExpiredStorageRows(env, 100000001);
  assert.equal(worldCalls, 11);
  assert.equal(batches, 2);
});