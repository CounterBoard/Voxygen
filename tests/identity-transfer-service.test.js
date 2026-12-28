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
              if (statement.includes("SELECT EXISTS(SELECT 1 FROM comments")) {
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
