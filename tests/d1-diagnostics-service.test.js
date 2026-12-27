import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getD1Diagnostics, sqlIdentifier } from "../bot/src/features/diagnostics/d1-diagnostics.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

test("SQL identifiers are quoted and embedded quotes are escaped", () => {
  assert.equal(sqlIdentifier("territories"), '"territories"');
  assert.equal(sqlIdentifier('odd"name'), '"odd""name"');
});

test("main-inspector authorization runs before D1 access", async () => {
  let dbCalls = 0;
  const authError = json({ ok: false, code: "AUTHENTICATION_REQUIRED" }, 401);
  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    { DB: { prepare() { dbCalls += 1; throw new Error("D1 must not be reached"); } } },
    {
      requireMainInspector: async () => ({ error: authError }),
      json,
    },
  );

  assert.equal(response, authError);
  assert.equal(response.status, 401);
  assert.equal(dbCalls, 0);
});

test("missing D1 binding returns the existing unavailable response", async () => {
  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    {},
    {
      requireMainInspector: async () => ({ user: { id: 1 } }),
      json,
    },
  );

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { ok: false, error: "Диагностика D1 недоступна" });
});

test("D1 diagnostics returns a read-only inventory and issues only SELECT/PRAGMA statements", async () => {
  const statements = [];
  const databaseTables = ["territories", "users"];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      statements.push(statement);
      return {
        async first() {
          return { row_count: 0 };
        },
        async all() {
          if (statement.includes("sqlite_master")) {
            return { results: databaseTables.map(name => ({ name })) };
          }
          return { results: [] };
        },
      };
    },
  };

  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    { DB },
    {
      requireMainInspector: async () => ({ user: { id: 1 } }),
      json,
    },
  );
  const report = await response.json();

  assert.equal(response.status, 200);
  assert.equal(report.ok, true);
  assert.equal(report.readOnly, true);
  assert.deepEqual(report.tables, [
    { table: "territories", rows: 0 },
    { table: "users", rows: 0 },
  ]);
  assert.ok(statements.length >= 4);
  assert.ok(statements.every(sql => /^(SELECT|PRAGMA)\b/i.test(sql.trimStart())), statements.join("\n"));
  assert.ok(!statements.some(sql => /\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|REPLACE)\b/i.test(sql)));
});

test("the diagnostics service stays read-only and never invokes schema bootstrap", () => {
  const source = readFileSync(
    new URL("../bot/src/features/diagnostics/d1-diagnostics.js", import.meta.url),
    "utf8",
  );
  assert.match(source, /deliberately avoids ensureWorldTables/);
  assert.doesNotMatch(source, /await ensureWorldTables\(|CREATE TABLE|INSERT INTO|UPDATE .* SET|DELETE FROM/);
});


test("D1 diagnostics reports safe app-setting metadata, event image volume and screenshot storage modes", async () => {
  const statements = [];
  const databaseTables = ["app_settings", "screenshots", "events"];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      statements.push(statement);
      return {
        async first() {
          if (statement.includes("SUM(LENGTH")) return { total_chars: 120000, max_chars: 104780 };
          return { row_count: 0 };
        },
        async all() {
          if (statement.includes("sqlite_master")) return { results: databaseTables.map(name => ({ name })) };
          if (statement.includes('PRAGMA table_info("app_settings")')) return { results: [{ name: "key" }, { name: "value" }] };
          if (statement.includes('PRAGMA table_info("screenshots")')) return { results: [{ name: "file_id" }, { name: "image_data" }] };
          if (statement.includes('PRAGMA table_info("events")')) return { results: [{ name: "image_data" }] };
          if (statement.includes("SELECT key, LENGTH(value)")) return { results: [
            { key: "world_map_legacy", value_characters: 104780, value_kind: "data_url" },
            { key: "GITHUB_TOKEN", value_characters: 40, value_kind: "text" },
          ] };
          if (statement.includes("storage_mode")) return { results: [
            { storage_mode: "legacy_image_data", rows: 1, image_characters: 155500 },
            { storage_mode: "telegram_file_id", rows: 4, image_characters: 0 },
          ] };
          return { results: [] };
        },
      };
    },
  };
  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    { DB },
    { requireMainInspector: async () => ({ user: { id: 1 } }), json },
  );
  const report = await response.json();

  assert.equal(report.readOnly, true);
  assert.deepEqual(report.appSettings, [
    { key: "world_map_legacy", valueCharacters: 104780, valueKind: "data_url" },
  ]);
  assert.deepEqual(report.screenshotStorage, [
    { storageMode: "legacy_image_data", rows: 1, imageCharacters: 155500 },
    { storageMode: "telegram_file_id", rows: 4, imageCharacters: 0 },
  ]);
  assert.ok(report.largeDataFields.some(item => item.table === "events" && item.column === "image_data"));
  assert.equal(report.databaseSize.available, false);
  assert.ok(report.summary.findings.some(item => item.code === "LARGE_TEXT_VALUE"));
  assert.ok(statements.every(sql => /^(SELECT|PRAGMA)\b/i.test(sql.trimStart())), statements.join("\n"));
  assert.ok(!statements.some(sql => /\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|REPLACE)\b/i.test(sql)));
});


test("D1 diagnostics reports event, request and screenshot retention metadata without reading image payloads", async () => {
  const statements = [];
  const tables = ["territories", "events", "event_create_requests", "screenshots"];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      statements.push(statement);
      return {
        bind(...values) { this.values = values; return this; },
        async first() {
          if (statement.includes("completed_missing_event")) return {
            total_rows: 3, older_rows: 1, completed_missing_event: 1,
            oldest_created_at: 1000, newest_created_at: 3000,
          };
          if (statement.includes("SELECT COUNT(*) AS total_rows")) return {
            total_rows: 2, active_rows: 1, inactive_rows: 1, past_rows: 1, overdue_rows: 1,
            active_image_characters: 0, inactive_image_characters: 155500,
          };
          if (statement.includes("SUM(LENGTH")) return { total_chars: 155500, max_chars: 155500 };
          return { row_count: 0, total_chars: 0, max_chars: 0 };
        },
        async all() {
          if (statement.includes("sqlite_master")) return { results: tables.map(name => ({ name })) };
          if (statement.includes('PRAGMA table_info("events")')) return { results: [
            { name: "id" }, { name: "event_at" }, { name: "active" }, { name: "created_at" },
            { name: "updated_at" }, { name: "image_data" }, { name: "territory_id" },
          ] };
          if (statement.includes('PRAGMA table_info("event_create_requests")')) return { results: [
            { name: "event_id" }, { name: "status" }, { name: "created_at" },
          ] };
          if (statement.includes('PRAGMA table_info("screenshots")')) return { results: [
            { name: "status" }, { name: "created_at" }, { name: "image_data" }, { name: "file_id" },
            { name: "territory_id" },
          ] };
          if (statement.includes('PRAGMA table_info("territories")')) return { results: [{ name: "status" }] };
          if (statement.includes("SELECT status, COUNT(*) AS row_count FROM event_create_requests")) return { results: [
            { status: "completed", row_count: 3 },
          ] };
          if (statement.includes("telegram_file_id_rows")) return { results: [
            { status: "rejected", row_count: 2, image_characters: 155500, telegram_file_id_rows: 1, oldest_created_at: 1000, newest_created_at: 2000 },
          ] };
          if (statement.includes("LENGTH(image_data) AS image_characters")) return { results: [
            { id: "event-old", event_at: 100, active: 0, created_at: 50, image_characters: 155500 },
          ] };
          if (statement.includes("GROUP BY \"status\"")) return { results: [{ status: "rejected", row_count: 2 }] };
          return { results: [] };
        },
      };
    },
  };
  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    { DB },
    { requireMainInspector: async () => ({ user: { id: 1 } }), json },
  );
  const report = await response.json();

  assert.equal(report.readOnly, true);
  assert.deepEqual(report.eventLifecycle, {
    available: true,
    totalRows: 2,
    activeRows: 1,
    inactiveRows: 1,
    pastRows: 1,
    overdueForPurgeRows: 1,
    activeImageCharacters: 0,
    inactiveImageCharacters: 155500,
    records: [{ id: "event-old", eventAt: 100, active: false, createdAt: 50, imageCharacters: 155500, hasImage: true }],
  });
  assert.equal(report.eventCreateRequests.completedWithoutEvent, 1);
  assert.equal(report.eventCreateRequests.olderThan30Days, 1);
  assert.equal(report.screenshotLifecycle.byStatus.rejected.imageCharacters, 155500);
  assert.equal(report.screenshotLifecycle.byStatus.rejected.telegramFileIdRows, 1);
  assert.ok(report.summary.findings.some(item => item.code === "EVENTS_OVERDUE_FOR_PURGE"));
  assert.ok(report.summary.findings.some(item => item.code === "COMPLETED_EVENT_REQUESTS_WITHOUT_EVENT"));
  assert.ok(report.summary.findings.some(item => item.code === "REJECTED_SCREENSHOT_MEDIA_RETAINED"));
  assert.ok(statements.some(sql => sql.includes("LENGTH(image_data) AS image_characters")));
  assert.ok(!statements.some(sql => /SELECT\s+(?:\w+\.)?image_data\b/i.test(sql) || /,\s*(?:\w+\.)?image_data\s+FROM/i.test(sql)));
  assert.ok(statements.every(sql => /^(SELECT|PRAGMA)\b/i.test(sql.trimStart())), statements.join("\\n"));
});


test("D1 diagnostics reports account references, stale locks and terminal workflow retention without mutations", async () => {
  const statements = [];
  const tables = ["users","user_directory","account_deletion_locks","events","comments","city_invites","manager_change_requests","territory_approval_sessions","customization_discounts","visual_discount_operations","financial_operations","bank_transactions"];
  const columns = {
    users: ["telegram_id","status"],
    user_directory: ["telegram_id","hidden"],
    account_deletion_locks: ["telegram_id","locked_at"],
    events: ["created_by"],
    comments: ["telegram_id"],
    city_invites: ["status","created_at","responded_at","target_telegram_id","invited_by"],
    manager_change_requests: ["status","expires_at","decided_at","created_at","target_telegram_id","initiator_telegram_id"],
    territory_approval_sessions: ["territory_id","updated_at"],
    customization_discounts: ["item_id","expires_at"],
    visual_discount_operations: ["update_id","status","created_at","updated_at"],
    financial_operations: ["status","created_at"],
    bank_transactions: ["status","created_at"],
  };
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      statements.push(statement);
      return {
        bind(...values) { this.values = values; return this; },
        async first() {
          if (statement.includes("removed_users")) return { removed_users: 2, verified_users: 8, verified_without_directory: 1 };
          if (statement.includes("visibleDirectoryRowsWithoutVerifiedUser")) return { row_count: 0 };
          if (statement.includes("FROM user_directory d")) return { row_count: 3 };
          if (statement.includes("FROM account_deletion_locks")) return { total_rows: 2, stale_rows: 1, missing_user_rows: 1 };
          if (statement.includes('FROM "events" x')) return { row_count: 4, removed_account_rows: 0 };
          if (statement.includes('FROM "comments" x')) return { row_count: 4, removed_account_rows: 2 };
          if (statement.includes("removed_account_rows")) return { row_count: 0, removed_account_rows: 0 };
          if (statement.includes("old_pending")) return { old_pending: 2, legacy_terminal: 3 };
          if (statement.includes("pending_past_expiry")) return { pending_past_expiry: 1, legacy_terminal: 2 };
          if (statement.includes("FROM territory_approval_sessions s")) return { row_count: 5 };
          if (statement.includes("customization_discounts WHERE expires_at")) return { row_count: 7 };
          if (statement.includes("FROM visual_discount_operations")) return { old_completed: 4, unfinished: 2 };
          if (statement.includes('FROM "financial_operations" WHERE status=\'processing\'')) return { processing_count: 2, oldest_created_at: 5000 };
          if (statement.includes('FROM "bank_transactions" WHERE status=\'processing\'')) return { processing_count: 1, oldest_created_at: 4000 };
          return { row_count: 0, total_chars: 0, max_chars: 0 };
        },
        async all() {
          if (statement.includes("sqlite_master")) return { results: tables.map(name => ({ name })) };
          const match = statement.match(/PRAGMA table_info\("([^"]+)"\)/);
          if (match) return { results: (columns[match[1]] || []).map(name => ({ name })) };
          return { results: [] };
        },
      };
    },
  };
  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    { DB },
    { requireMainInspector: async () => ({ user: { id: 1 } }), json },
  );
  const report = await response.json();

  assert.equal(report.readOnly, true);
  assert.equal(report.accountLifecycle.removedUsers, 2);
  assert.equal(report.accountLifecycle.verifiedUsersMissingDirectory, 1);
  assert.equal(report.accountLifecycle.deletionLocks, 2);
  assert.equal(report.accountLifecycle.staleDeletionLocks, 1);
  assert.equal(report.accountLifecycle.deletionLocksWithoutUser, 1);
  assert.deepEqual(report.orphanUserRelations, [
    { table: "events", column: "created_by", missingAccountRows: 4, removedAccountRows: 0 },
  ]);
  assert.ok(!report.orphanUserRelations.some(item => ["comments", "comment_replies", "screenshots"].includes(item.table)),
    "retained content author references are reported in authorHistory, not as broken operational relations");
  assert.equal(report.workflowLifecycle.pendingInvitesOlderThan30Days, 2);
  assert.equal(report.workflowLifecycle.legacyTerminalInvites, 3);
  assert.equal(report.workflowLifecycle.pendingManagerChangesPastExpiry, 1);
  assert.equal(report.workflowLifecycle.legacyTerminalManagerChanges, 2);
  assert.equal(report.workflowLifecycle.approvalSessionsWithoutPendingTerritory, 5);
  assert.equal(report.workflowLifecycle.expiredDiscountRows, 7);
  assert.equal(report.workflowLifecycle.completedVisualDiscountOperationsOlderThan24Hours, 4);
  assert.equal(report.workflowLifecycle.unfinishedVisualDiscountOperations, 2);
  assert.equal(report.workflowLifecycle.processingFinancialOperations, 2);
  assert.equal(report.workflowLifecycle.oldestProcessingFinancialOperationAt, 5000);
  assert.equal(report.workflowLifecycle.processingBankTransactions, 1);
  assert.equal(report.workflowLifecycle.oldestProcessingBankTransactionAt, 4000);
  assert.ok(report.summary.findings.some(item => item.code === "ACCOUNT_DIRECTORY_LIFECYCLE_REVIEW"));
  assert.ok(report.summary.findings.some(item => item.code === "ACCOUNT_DELETION_LOCKS_NEED_REVIEW"));
  assert.ok(report.summary.findings.some(item => item.code === "HISTORICAL_ROWS_REFERENCE_MISSING_USERS"));
  assert.ok(report.summary.findings.some(item => item.code === "WORKFLOW_RECORDS_NEED_RETENTION_REVIEW"));
  assert.ok(statements.every(sql => /^(SELECT|PRAGMA)\b/i.test(sql.trimStart())), statements.join("\n"));
  assert.ok(!statements.some(sql => /\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|REPLACE)\b/i.test(sql)));
});


test("D1 diagnostics inventories historical author ownership and age without exposing identifiers or changing data", async () => {
  const statements = [];
  const tables = ["users", "comments", "comment_replies", "ratings", "inspector_ratings", "screenshots"];
  const columns = {
    users: ["telegram_id", "status"],
    comments: ["telegram_id", "created_at", "author_mc_nickname"],
    comment_replies: ["telegram_id", "created_at"],
    ratings: ["telegram_id", "created_at"],
    inspector_ratings: ["telegram_id", "created_at"],
    screenshots: ["telegram_id", "created_at", "author_mc_nickname"],
  };
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      statements.push(statement);
      return {
        bind(...values) { this.values = values; return this; },
        async first() {
          if (statement.includes("COUNT(DISTINCT telegram_id)")) return {
            total_rows: 8, distinct_authors: 3, rows_without_author: 0,
            missing_account_rows: 2, removed_account_rows: 1, verified_account_rows: 5,
            missing_nickname_snapshot: statement.includes("author_mc_nickname") ? 2 : null,
            older_30_days: 4, older_90_days: 3, older_365_days: 1,
            oldest_created_at: 1000, newest_created_at: 9000,
          };
          return { row_count: 0 };
        },
        async all() {
          if (statement.includes("sqlite_master")) return { results: tables.map(name => ({ name })) };
          const match = statement.match(/PRAGMA table_info\("([^"]+)"\)/);
          if (match) return { results: (columns[match[1]] || []).map(name => ({ name })) };
          return { results: [] };
        },
      };
    },
  };
  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    { DB },
    { requireMainInspector: async () => ({ user: { id: 1 } }), json },
  );
  const report = await response.json();

  assert.equal(report.readOnly, true);
  assert.equal(report.authorHistory.available, true);
  assert.equal(report.authorHistory.tables.length, 5);
  const comments = report.authorHistory.tables.find(item => item.table === "comments");
  assert.deepEqual(comments, {
    table: "comments", rows: 8, distinctAuthors: 3, rowsWithoutAuthor: 0,
    missingAccountRows: 2, removedAccountRows: 1, verifiedAccountRows: 5,
    nicknameSnapshotColumn: "author_mc_nickname", rowsMissingNicknameSnapshot: 2,
    olderThan30Days: 4, olderThan90Days: 3, olderThan365Days: 1,
    oldestCreatedAt: 1000, newestCreatedAt: 9000,
  });
  const replies = report.authorHistory.tables.find(item => item.table === "comment_replies");
  assert.equal(replies.nicknameSnapshotColumn, null);
  assert.equal(replies.rowsMissingNicknameSnapshot, null);
  assert.ok(report.summary.findings.some(item => item.code === "AUTHOR_HISTORY_NEEDS_REVIEW"));
  assert.ok(!JSON.stringify(report.authorHistory).includes("telegram_id"));
  assert.ok(statements.every(sql => /^(SELECT|PRAGMA)\b/i.test(sql.trimStart())), statements.join("\\n"));
  assert.ok(!statements.some(sql => /\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|REPLACE)\b/i.test(sql)));
});


test("D1 diagnostics separates retained authors and ignores detached-account sentinel references", async () => {
  const statements = [];
  const tables = [
    "users", "territories", "territory_managers", "events", "screenshots",
    "territory_awards", "telegram_award_packs", "customization_categories",
    "customization_items", "theme_access_settings", "global_setting_overrides",
    "comments", "comment_replies",
  ];
  const columns = {
    users: ["telegram_id", "status"],
    territories: ["owner_telegram_id", "requested_by_id", "status"],
    territory_managers: ["telegram_id", "granted_by"],
    events: ["id", "event_at", "active", "created_at", "updated_at", "created_by", "image_data"],
    screenshots: ["telegram_id", "moderated_by", "created_at", "status", "image_data"],
    territory_awards: ["awarded_by_telegram_id"],
    telegram_award_packs: ["added_by_telegram_id"],
    customization_categories: ["created_by"],
    customization_items: ["created_by", "image_data"],
    theme_access_settings: ["updated_by"],
    global_setting_overrides: ["updated_by"],
    comments: ["telegram_id", "created_at", "author_mc_nickname"],
    comment_replies: ["telegram_id", "created_at"],
  };
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      statements.push(statement);
      return {
        bind(...values) { this.values = values; return this; },
        async first() {
          if (statement.includes("COUNT(DISTINCT telegram_id)")) {
            return { total_rows: 2, distinct_authors: 2, rows_without_author: 0,
              missing_account_rows: 2, removed_account_rows: 0, verified_account_rows: 0,
              missing_nickname_snapshot: 0, older_30_days: 0, older_90_days: 0,
              older_365_days: 0, oldest_created_at: 1, newest_created_at: 2 };
          }
          if (statement.includes('FROM "events" x') && statement.includes("AS removed_account_rows")) {
            return { row_count: 1, removed_account_rows: 0 };
          }
          return { row_count: 0, removed_account_rows: 0, total_chars: 0, max_chars: 0 };
        },
        async all() {
          if (statement.includes("sqlite_master")) return { results: tables.map(name => ({ name })) };
          const match = statement.match(/PRAGMA table_info\("([^"]+)"\)/);
          if (match) return { results: (columns[match[1]] || []).map(name => ({ name })) };
          return { results: [] };
        },
      };
    },
  };
  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    { DB },
    { requireMainInspector: async () => ({ user: { id: 1 } }), json },
  );
  const report = await response.json();

  assert.equal(report.readOnly, true);
  assert.deepEqual(report.orphanUserRelations, [
    { table: "events", column: "created_by", missingAccountRows: 1, removedAccountRows: 0 },
  ]);
  assert.equal(report.authorHistory.tables.find(item => item.table === "comments").missingAccountRows, 2);
  assert.equal(report.authorHistory.tables.find(item => item.table === "comment_replies").missingAccountRows, 2);

  const relationQueries = statements.filter(sql => sql.includes("AS removed_account_rows") && sql.includes("WHERE x."));
  for (const [table, column] of [
    ["territories", "requested_by_id"],
    ["territory_managers", "granted_by"],
    ["events", "created_by"],
    ["screenshots", "moderated_by"],
    ["territory_awards", "awarded_by_telegram_id"],
    ["telegram_award_packs", "added_by_telegram_id"],
    ["customization_categories", "created_by"],
    ["customization_items", "created_by"],
    ["theme_access_settings", "updated_by"],
    ["global_setting_overrides", "updated_by"],
  ]) {
    const query = relationQueries.find(sql => sql.includes(`FROM "${table}" x`) && sql.includes(`x."${column}"`));
    assert.ok(query && query.includes(`x."${column}"<>0`),
      `${table}.${column} must ignore the reserved non-account sentinel`);
  }
  assert.ok(!relationQueries.some(sql => sql.includes('FROM "comments" x') || sql.includes('FROM "comment_replies" x') || sql.includes('FROM "screenshots" x') && sql.includes('x."telegram_id"')),
    "retained content authors belong in authorHistory, not the orphan relation list");
  assert.ok(statements.every(sql => /^(SELECT|PRAGMA)\b/i.test(sql.trimStart())), statements.join("\\n"));
});


test("D1 diagnostics does not excuse orphan territory rows because a legacy deleted_territories archive exists", async () => {
  const statements = [];
  const tables = ["territories", "gem_spend_log", "deleted_territories"];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      statements.push(statement);
      return {
        bind(...values) { this.values = values; return this; },
        async first() {
          if (statement.includes("COUNT(*) AS row_count FROM deleted_territories")) return { row_count: 3 };
          if (statement.includes("MIN(x.") && statement.includes('FROM "gem_spend_log" x')) {
            return { oldest: 1000, newest: 2000 };
          }
          if (statement.includes('FROM "gem_spend_log" x') && statement.includes("LEFT JOIN territories")) return { row_count: 2 };
          return { row_count: 0 };
        },
        async all() {
          if (statement.includes("sqlite_master")) return { results: tables.map(name => ({ name })) };
          if (statement.includes('PRAGMA table_info("gem_spend_log")')) return { results: [{ name: "territory_id" }, { name: "telegram_id" }, { name: "created_at" }] };
          if (statement.includes('SELECT DISTINCT x.territory_id AS id FROM "gem_spend_log"')) return { results: [{ id: "deleted-city-1" }] };
          return { results: [] };
        },
      };
    },
  };
  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    { DB },
    { requireMainInspector: async () => ({ user: { id: 1 } }), json },
  );
  const report = await response.json();

  assert.equal(report.readOnly, true);
  assert.deepEqual(report.legacyDeletedTerritoryArchive, { available: true, rows: 3 });
  assert.deepEqual(report.orphanTerritories, [{
    table: "gem_spend_log", rows: 2, sampleIds: ["deleted-city-1"],
    timestampColumn: "created_at", oldestTimestamp: 1000, newestTimestamp: 2000,
  }]);
  assert.ok(report.summary.findings.some(item => item.code === "LEGACY_DELETED_TERRITORY_ARCHIVE_NEEDS_CLEANUP"));
  assert.ok(report.summary.findings.some(item => item.code === "TERRITORY_REFERENCES_WITHOUT_LIVE_TERRITORY"));
  assert.ok(!statements.some(sql => sql.includes("JOIN deleted_territories")),
    "legacy archive membership must not suppress orphan cleanup findings");
  assert.ok(statements.every(sql => /^(SELECT|PRAGMA)\b/i.test(sql.trimStart())), statements.join("\\n"));
});
