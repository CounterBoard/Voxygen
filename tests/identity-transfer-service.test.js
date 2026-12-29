import test from "node:test";
import assert from "node:assert/strict";
import { createIdentityTransferService } from "../bot/src/features/users/identity-transfer-service.js";

test("Telegram ID rekey refuses a destination account that owns historical events", async () => {
  const statements = [];
  let batchCalls = 0;
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      statements.push(statement);
      return {
        bind(...values) {
          return {
            async all() {
              if (statement.includes("account_deletion_locks")) return { results: [] };
              if (statement.includes("SELECT id FROM screenshots")) return { results: [] };
              return { results: [] };
            },
            async first() {
              if (statement.includes("SELECT telegram_id,telegram_username,mc_nickname,status,created_at")) {
                return {
                  telegram_id: 100,
                  telegram_username: "source",
                  mc_nickname: "SourcePlayer",
                  status: "verified",
                  created_at: 1000,
                  xuid: null,
                  skin_texture_id: null,
                };
              }
              if (statement.includes("SELECT telegram_id,status,telegram_username,mc_nickname")) return null;
              if (statement.includes("EXISTS(SELECT 1 FROM comments")) {
                return { has_comments: 0, has_replies: 0, has_screenshots: 0, has_events: 1 };
              }
              return null;
            },
            async run() { return { success: true, meta: { changes: 0 } }; },
          };
        },
        async all() { return { results: [] }; },
        async first() { return null; },
        async run() { return { success: true, meta: { changes: 0 } }; },
      };
    },
    async batch() {
      batchCalls += 1;
      throw new Error("rekey batch must not run when destination history exists");
    },
  };
  const service = createIdentityTransferService({
    ensureWorldTables: async () => {},
    ensureRecruitmentTable: async () => {},
    ensureManagerChangeTables: async () => {},
    ensureUserPreferenceTables: async () => {},
    ensureEventsTables: async () => {},
    ensureApprovalSessionsTable: async () => {},
    ensureGlobalSettingsTable: async () => {},
    normalizeUsername: value => String(value || "").replace(/^@+/, "").trim(),
    reconcileTerritoryVisualEquipment: async () => {},
    deleteScreenshotMediaForIds: async () => {},
  });

  await assert.rejects(
    service.rekeyManagedUserId(
      { DB },
      { oldId: 100, newId: 200, username: "source", nickname: "SourcePlayer" },
    ),
    /Новый Telegram ID уже связан с сохранённой историей другого автора/,
  );
  assert.equal(batchCalls, 0);
  assert.ok(statements.some(sql => sql.includes("EXISTS(SELECT 1 FROM events WHERE created_by=?)")));
});


test("Telegram ID rekey detaches source-authored history and does not delete screenshot media", async () => {
  const batchStatements = [];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      return {
        bind(...values) {
          return {
            sql: statement,
            values,
            async all() {
              if (statement.includes("account_deletion_locks")) return { results: [] };
              if (statement.includes("SELECT territory_id FROM city_memberships")) return { results: [] };
              if (statement.includes("SELECT id,name,owner_telegram_username FROM territories")) return { results: [] };
              return { results: [] };
            },
            async first() {
              if (statement.includes("SELECT telegram_id,telegram_username,mc_nickname,status,created_at")) {
                return { telegram_id: 100, telegram_username: "source", mc_nickname: "SourcePlayer", status: "verified", created_at: 1000, xuid: null, skin_texture_id: null };
              }
              if (statement.includes("SELECT telegram_id,status,telegram_username,mc_nickname")) return null;
              if (statement.includes("EXISTS(SELECT 1 FROM comments")) return { has_comments: 0, has_replies: 0, has_screenshots: 0, has_events: 0 };
              if (statement.includes("SELECT id FROM user_directory")) return null;
              return null;
            },
            async run() { return { success: true, meta: { changes: 1 } }; },
          };
        },
      };
    },
    async batch(statements) {
      batchStatements.push(...statements.map(statement => ({ sql: statement.sql, values: statement.values })));
      return statements.map(() => ({ success: true, meta: { changes: 1 } }));
    },
  };
  const service = createIdentityTransferService({
    ensureWorldTables: async () => {},
    ensureRecruitmentTable: async () => {},
    ensureManagerChangeTables: async () => {},
    ensureUserPreferenceTables: async () => {},
    ensureEventsTables: async () => {},
    ensureApprovalSessionsTable: async () => {},
    ensureGlobalSettingsTable: async () => {},
    normalizeUsername: value => String(value || "").replace(/^@+/, "").trim(),
    reconcileTerritoryVisualEquipment: async () => {},
  });

  await service.rekeyManagedUserId(
    { DB },
    { oldId: 100, newId: 200, username: "source", nickname: "SourcePlayer" },
  );

  for (const table of ["comment_replies", "comments", "screenshots"]) {
    assert.ok(batchStatements.some(item => item.sql.includes(`UPDATE ${table} SET telegram_id=0 WHERE telegram_id=?`)), `${table} must be detached from the source ID`);
    assert.ok(!batchStatements.some(item => item.sql.includes(`DELETE FROM ${table}`)), `${table} must be retained`);
  }
  assert.ok(batchStatements.some(item => item.sql.includes("DELETE FROM ratings WHERE telegram_id=?")));
  assert.ok(batchStatements.some(item => item.sql.includes("DELETE FROM inspector_ratings WHERE telegram_id=?")));
  assert.ok(!batchStatements.some(item => item.sql.includes("DELETE FROM screenshot_media_messages")));
  assert.ok(!batchStatements.some(item => item.sql.includes("DELETE FROM screenshots")));

  const recipientDetach = batchStatements.find(item => item.sql.includes("UPDATE bank_transactions SET target_telegram_id=NULL,target_query='' WHERE target_telegram_id=? AND actor_telegram_id<>?") && item.values[0] === 100);
  assert.deepEqual(recipientDetach?.values, [100, 100], "transactions owned by other actors must anonymize the source recipient");
  const actorTransfer = batchStatements.find(item => item.sql.includes("UPDATE bank_transactions SET actor_telegram_id=? WHERE actor_telegram_id=?"));
  assert.deepEqual(actorTransfer?.values, [200, 100], "source-owned bank history must follow the replacement account");
  const selfTargetTransfer = batchStatements.find(item => item.sql.includes("UPDATE bank_transactions SET target_telegram_id=? WHERE target_telegram_id=? AND actor_telegram_id=?"));
  assert.deepEqual(selfTargetTransfer?.values, [200, 100, 200], "only source-owned self-target references may follow the new ID");
  assert.ok(!batchStatements.some(item => item.sql === "UPDATE bank_transactions SET target_telegram_id=? WHERE target_telegram_id=?"), "do not reassign another actor recipient history");
});
