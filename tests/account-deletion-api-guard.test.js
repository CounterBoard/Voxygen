import test from "node:test";
import assert from "node:assert/strict";
import { createPermissions } from "../bot/src/auth/permissions.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function setup({ lockedIds = [], currentUser = { id: 42, username: "viewer" }, inspectorId = "1" } = {}) {
  const calls = [];
  const env = {
    INSPECTOR_CHAT_ID: inspectorId,
    DB: {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              async first() {
                calls.push({ sql, values });
                if (sql.includes("account_deletion_locks")) {
                  return lockedIds.includes(Number(values[0])) ? { locked: 1 } : null;
                }
                if (sql.includes("FROM users")) return { telegram_id: Number(values[0]), status: "verified", mc_nickname: "Viewer" };
                if (sql.includes("FROM inspectors")) return null;
                return null;
              },
            };
          },
        };
      },
    },
  };
  const dependencies = {
    getCurrentUser: async () => currentUser,
    json,
    ensureWorldTables: async () => { calls.push({ ensureWorldTables: true }); },
  };
  return { permissions: createPermissions(dependencies), env, calls };
}

test("requireUser returns a stable 409 and blocks all downstream work for a locked account", async () => {
  const { permissions, env, calls } = setup({ lockedIds: [42] });
  const result = await permissions.requireUser(new Request("https://voxygen.test/api/me"), env);
  assert.equal(result.error.status, 409);
  assert.deepEqual(await result.error.json(), {
    ok: false,
    code: "ACCOUNT_DELETION_IN_PROGRESS",
    error: "Аккаунт находится в процессе удаления",
  });
  assert.equal(calls.filter(call => call.sql?.includes("account_deletion_locks")).length, 1);
});

test("requireVerifiedUser rejects a locked account before reading its profile", async () => {
  const { permissions, env, calls } = setup({ lockedIds: [42] });
  const result = await permissions.requireVerifiedUser(new Request("https://voxygen.test/api/me"), env);
  assert.equal(result.error.status, 409);
  assert.equal(calls.some(call => call.sql?.includes("FROM users")), false);
});

test("main inspector can still authenticate and retry deletion of another locked account", async () => {
  const { permissions, env } = setup({
    lockedIds: [42],
    currentUser: { id: 1, username: "inspector" },
    inspectorId: "1",
  });
  const result = await permissions.requireMainInspector(new Request("https://voxygen.test/api/admin/users"), env);
  assert.equal(result.error, undefined);
  assert.equal(result.user.id, 1);
});

test("unlocked users retain the existing authentication contract", async () => {
  const { permissions, env } = setup();
  const result = await permissions.requireUser(new Request("https://voxygen.test/api/me"), env);
  assert.deepEqual(result.user, { id: 42, username: "viewer" });
  assert.equal(result.error, undefined);
});

test("profile and settings endpoints return the deletion conflict before any profile or preference writes", async () => {
  const { createUserProfileService } = await import("../bot/src/features/users/profile-service.js");
  const { createUserSettingsService } = await import("../bot/src/features/settings/service.js");
  const conflict = json({
    ok: false,
    code: "ACCOUNT_DELETION_IN_PROGRESS",
    error: "Аккаунт находится в процессе удаления",
  }, 409);
  const requireUser = async () => ({ error: conflict });
  const profile = createUserProfileService({ requireUser });
  const settings = createUserSettingsService({ requireUser });
  const env = {
    DB: {
      prepare() { throw new Error("locked account must not reach profile/settings D1 operations"); },
    },
  };
  assert.equal(await profile.getMe(new Request("https://voxygen.test/api/me"), env), conflict);
  assert.equal(await settings.getUserSettings(new Request("https://voxygen.test/api/user-settings"), env), conflict);
  assert.equal(await settings.saveUserSettings(new Request("https://voxygen.test/api/user-settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ eventNotifications: true }),
  }), env), conflict);
});
