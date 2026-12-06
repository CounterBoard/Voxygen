import test from "node:test";
import assert from "node:assert/strict";
import { createUserManagementService } from "../bot/src/features/users/management-service.js";

function createHarness({ inspectorId, targetUsername, targetId = 9001 } = {}) {
  const calls = [];
  const service = createUserManagementService({
    requireMainInspector: async () => ({ user: { id: 1, username: "chief" } }),
    ensureWorldTables: async () => {},
    json: (body, status = 200) => ({ body, status }),
    normalizeUsername: value => String(value || "").replace(/^@+/, "").trim(),
    removeManagedUserRelations: async (_env, id) => { calls.push({ cleanup: id }); },
  });
  const DB = {
    prepare(sql) {
      return {
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.push({ sql: String(sql), values: this.values });
          if (String(sql).includes("FROM user_directory")) return { id: "directory-1", telegram_id: targetId, telegram_username: targetUsername };
          return null;
        },
        async run() { calls.push({ run: String(sql), values: this.values }); return { meta: { changes: 1 } }; },
      };
    },
  };
  return { service, calls, env: { DB, INSPECTOR_CHAT_ID: inspectorId } };
}

test("main inspector cannot be deleted when configured by Telegram username", async () => {
  const h = createHarness({ inspectorId: "@Chief", targetUsername: "chief" });
  const result = await h.service.deleteManagedUser(new Request("https://voxygen.test/api/admin/users/delete/directory-1", { method: "POST" }), h.env, "directory-1");
  assert.equal(result.status, 403);
  assert.deepEqual(result.body, { ok: false, error: "Главного инспектора удалить нельзя" });
  assert.equal(h.calls.some(call => call.cleanup), false);
  assert.equal(h.calls.some(call => String(call.run || "").includes("account_deletion_locks")), false);
});

test("main inspector numeric-ID deletion protection remains unchanged", async () => {
  const h = createHarness({ inspectorId: "9001", targetUsername: "chief" });
  const result = await h.service.deleteManagedUser(new Request("https://voxygen.test/api/admin/users/delete/directory-1", { method: "POST" }), h.env, "directory-1");
  assert.equal(result.status, 403);
  assert.equal(h.calls.some(call => call.cleanup), false);
});
