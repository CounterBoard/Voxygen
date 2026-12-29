import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const profileService = await readFile(new URL("../bot/src/features/users/profile-service.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../bot/src/worker.js", import.meta.url), "utf8");

test("profile service keeps Telegram username snapshots synchronized across active and historical tables", () => {
  for (const statement of [
    "UPDATE users SET telegram_username=? WHERE telegram_id=?",
    "UPDATE user_directory SET telegram_username=?,updated_at=? WHERE telegram_id=?",
    "UPDATE inspectors SET telegram_username=? WHERE telegram_id=?",
    "UPDATE comments SET telegram_username=? WHERE telegram_id=?",
    "UPDATE screenshots SET telegram_username=? WHERE telegram_id=?",
    "UPDATE territories SET owner_telegram_username=? WHERE owner_telegram_id=?",
    "UPDATE territories SET requested_by_username=? WHERE requested_by_id=?",
  ]) assert.ok(profileService.includes(statement), "missing username snapshot update: " + statement);
  assert.ok(profileService.includes("Promise.all(updates.map(statement=>statement.run().catch(()=>null)))"));
});

test("profile loading keeps external skin and owner-repair work off the response path when waitUntil is available", () => {
  assert.ok(profileService.includes("ctx.waitUntil(skinRefreshTask)"));
  assert.ok(profileService.includes("ctx.waitUntil(repairTask)"));
  assert.ok(profileService.includes("else await skinRefreshTask"));
  assert.ok(profileService.includes("else await repairTask"));
  assert.ok(profileService.includes("skinCheckDue"));
});

test("profile API includes account creation timestamp for browser operation generation", () => {
  assert.match(profileService, /SELECT telegram_id, telegram_username, mc_nickname, status, xuid, skin_texture_id, skin_checked_at, created_at FROM users/);
  assert.match(profileService, /profile:profile\|\|null/);
});

test("frontend profile state keeps account creation generation for regular and inspector accounts", async () => {
  const frontend = await readFile(new URL("../src/features/profile/useTelegramProfile.js", import.meta.url), "utf8");
  assert.match(frontend, /createdAt: Number\(data\.accountCreatedAt \?\? data\.profile\.created_at\)/);
  assert.match(frontend, /createdAt: Number\(data\.accountCreatedAt\) \|\| null/);
  assert.match(frontend, /accountGeneration: data.accountGeneration/);
});

test("profile API exposes a creation timestamp for inspector-only accounts", () => {
  assert.match(profileService, /SELECT created_at FROM inspectors WHERE telegram_id=\? LIMIT 1/);
  assert.match(profileService, /accountCreatedAt,accountGeneration,profile:profile\|\|null/);
});

test("Worker composes profile and Telegram username synchronization through the feature boundary", () => {
  assert.ok(worker.includes("createUserProfileService"));
  assert.ok(worker.includes("syncTelegramUsernameEverywhere,"));
  assert.ok(worker.includes("getMe,"));
});
