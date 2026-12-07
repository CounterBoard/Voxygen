import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryScreenshotsService } from "../bot/src/features/territories/screenshots-service.js";

function harness(overrides = {}) {
  const calls = { sql: [], telegram: [], multipart: [], files: [], achievements: [], roleLookups: [], notifications: [], photoNotifications: [], ensured: 0 };
  const DB = {
    prepare(sql) {
      const statement = {
        sql: String(sql), values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.sql.push({ method: "first", sql: this.sql, values: this.values });
          if (this.sql.includes("FROM screenshots s") && this.sql.includes("WHERE s.id")) {
            return overrides.screenshot ?? {
              id: "shot-1", territory_id: "city-1", telegram_id: 44,
              status: "pending", file_id: "file-1", image_data: null,
              requested_by_id: 44, owner_telegram_id: 9001, is_government: 0,
            };
          }
          if (this.sql.includes("FROM account_deletion_locks")) return overrides.deletionLock ?? null;
          if (this.sql.includes("FROM territories WHERE id=? AND status='approved'")) return overrides.territory ?? { id: "city-1", name: "North", owner_telegram_id: 9001, is_government: 0 };
          if (this.sql.includes("FROM city_memberships")) return overrides.membership ? { 1: 1 } : null;
          return overrides.firstResult ?? null;
        },
        async all() {
          calls.sql.push({ method: "all", sql: this.sql, values: this.values });
          return { results: overrides.rows ?? [{
            id: "shot-1", territory_id: "city-1", telegram_id: 44,
            telegram_username: "@reviewer", status: "approved", created_at: 123,
            mc_nickname: "Player", reply_text: null,
          }] };
        },
        async run() {
          calls.sql.push({ method: "run", sql: this.sql, values: this.values });
          return { meta: { changes: overrides.changes ?? 1 } };
        },
      };
      return statement;
    },
  };
  const service = createTerritoryScreenshotsService({
    requireUser: async () => overrides.auth ?? { user: { id: 44, username: "reviewer" } },
    requireVerifiedUser: async () => overrides.auth ?? { user: { id: 44, username: "reviewer" } },
    ensureWorldTables: async () => { calls.ensured += 1; },
    getRoleByTelegramId: async (...args) => { calls.roleLookups.push(args); return overrides.role ?? "user"; },
    getTerritoryManagerRows: async () => overrides.managers ?? [{ telegram_id: 9001 }],
    normalizeUsername: value => value ? `@${String(value).replace(/^@+/, "")}` : "",
    isTerritoryManager: async () => typeof overrides.isManager === "function" ? overrides.isManager() : overrides.isManager ?? true,
    telegram: async (...args) => { calls.telegram.push(args); return { response: { ok: true }, data: { ok: true, result: { file_path: "photos/screenshot.jpg" } } }; },
    telegramMultipart: async (...args) => { calls.multipart.push(args); return { response: { ok: true }, data: { ok: true, result: { photo: [{ file_id: "photo-file-id", file_unique_id: "photo-unique-id" }] } } }; },
    telegramFile: async (...args) => { calls.files.push(args); return new Response("telegram-image", { status: 200, headers: { "Content-Type": "image/jpeg" } }); },
    evaluateAchievementsForTerritory: async (...args) => { calls.achievements.push(args); },
    notifyTerritoryManagers: async (...args) => { calls.notifications.push(args); },
    notifyTerritoryPhoto: async (...args) => { calls.photoNotifications.push(args); return 1; },
    escapeHtml: value => String(value ?? '').replace(/[&<>\"]/g, ''),
    stripMinecraftFormatting: value => String(value ?? '').replace(/§[0-9A-FK-ORa-fk-or]/g, ''),
    json: (body, status = 200) => ({ body, status }),
    withCors: response => response,
  });
  return { ...service, DB, calls, env: { DB, BOT_TOKEN: "test-token" } };
}

test("approved screenshot listing preserves author fallback and absolute image URLs", async () => {
  const h = harness();
  const result = await h.getScreenshots({ url: "https://voxygen.test/api/screenshots?territoryId=city-1" }, h.env, new URL("https://voxygen.test/api/screenshots?territoryId=city-1"));
  assert.equal(result.body.ok, true);
  assert.equal(result.body.screenshots[0].author, "Player");
  assert.equal(result.body.screenshots[0].url, "https://voxygen.test/api/screenshots/shot-1");
  assert.equal(h.calls.ensured, 1);
  assert.ok(h.calls.sql[0].sql.includes("s.status = 'approved'"));
});

test("screenshot moderation requires manager or main-inspector access and updates pending rows once", async () => {
  const h = harness();
  const result = await h.moderateScreenshot({ json: async () => ({ approve: true }) }, h.env, "shot-1");
  assert.equal(result.body.ok, true);
  assert.equal(result.body.status, "approved");
  assert.ok(h.calls.sql.some(x => x.method === "run" && x.sql.includes("WHERE id = ? AND status = 'pending'")));
  assert.equal(h.calls.achievements.length, 1);
});

test("screenshot moderation rejects unrelated users without writing", async () => {
  const h = harness({ isManager: false });
  const result = await h.moderateScreenshot({ json: async () => ({ approve: false }) }, h.env, "shot-1");
  assert.equal(result.status, 403);
  assert.equal(h.calls.sql.some(x => x.method === "run"), false);
});

test("screenshot moderation reports an already processed row on an atomic update race", async () => {
  const h = harness({ changes: 0 });
  const result = await h.moderateScreenshot({ json: async () => ({ approve: false }) }, h.env, "shot-1");
  assert.equal(result.status, 409);
  assert.equal(h.calls.achievements.length, 0);
});

test("government screenshot deletion remains main-inspector only", async () => {
  const h = harness({ screenshot: {
    id: "shot-1", territory_id: "city-1", status: "approved",
    owner_telegram_id: 9001, is_government: 1,
  } });
  const result = await h.deleteScreenshot({}, h.env, "shot-1");
  assert.equal(result.status, 403);
  assert.equal(h.calls.sql.some(x => x.method === "run"), false);
});

test("cached approved screenshot delivery returns JPEG bytes without Telegram lookup", async () => {
  const h = harness({ screenshot: {
    id: "shot-1", status: "approved", file_id: "file-1",
    image_data: btoa("jpeg-bytes"),
  } });
  const response = await h.serveScreenshot({}, h.env, "shot-1");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "image/jpeg");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(new TextDecoder().decode(await response.arrayBuffer()), "jpeg-bytes");
  assert.equal(h.calls.telegram.length, 0);
});

test("Telegram screenshot callback rejects unauthorized actors before moderation", async () => {
  const h = harness({ isManager: false });
  const result = await h.handleScreenshotCallback(h.env, {
    id: "callback-1", data: "screenshot_ok:shot-1",
    from: { id: 123 }, message: { chat: { id: 9001 }, message_id: 77 },
  });
  assert.equal(result.body.ok, true);
  assert.equal(h.calls.telegram[0][1], "answerCallbackQuery");
  assert.equal(h.calls.telegram[0][2].show_alert, true);
  assert.equal(h.calls.sql.some(x => x.method === "run"), false);
});

 
test("uncached approved screenshot delivery uses the centralized Telegram file helper", async () => {
  const h = harness({ screenshot: {
    id: "shot-1", status: "approved", file_id: "file-1", image_data: null,
  } });
  const response = await h.serveScreenshot({}, h.env, "shot-1");
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "telegram-image");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(h.calls.telegram[0][1], "getFile");
  assert.equal(h.calls.files[0][1], "photos/screenshot.jpg");
});

test("screenshot feature does not construct token-bearing Telegram URLs", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../bot/src/features/territories/screenshots-service.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /TELEGRAM_API|api\.telegram\.org|env\.BOT_TOKEN/);
  assert.match(source, /telegramMultipart\(env,'sendPhoto',tgForm\)/);
  assert.match(source, /telegramFile\(env,filePath\)/);
  const workerSource = readFileSync(new URL("../bot/src/worker.js", import.meta.url), "utf8");
  assert.match(workerSource, /telegramMultipart,\s*telegramFile,/);
});


test("HTTP screenshot moderation rechecks verified manager rights inside the status update", async () => {
  const h = harness({ isManager: true });
  const result = await h.moderateScreenshot({ json: async () => ({ approve: true }) }, h.env, "shot-1");
  assert.equal(result.body.ok, true);
  const update = h.calls.sql.find(query => query.method === "run" && query.sql.includes("UPDATE screenshots"));
  assert.ok(update);
  assert.match(update.sql, /u.status='verified'/);
  assert.match(update.sql, /territory_managers tm WHERE tm.territory_id=t.id/);
  assert.deepEqual(update.values.slice(3), ["shot-1", 44, 0, 44]);
});

test("main inspector screenshot moderation keeps its configured role branch", async () => {
  const h = harness({ role: "main_inspector", isManager: false });
  const result = await h.moderateScreenshot({ json: async () => ({ approve: false }) }, h.env, "shot-1");
  assert.equal(result.body.status, "rejected");
  const update = h.calls.sql.find(query => query.method === "run" && query.sql.includes("UPDATE screenshots"));
  assert.ok(update);
  assert.match(update.sql, /\?=1 OR EXISTS/);
  assert.equal(update.values[5], 1);
  assert.deepEqual(h.calls.roleLookups[0], [h.env, 44, "reviewer"]);
});

test("approved screenshot deletion rechecks the current verified manager role", async () => {
  const h = harness({
    isManager: true,
    screenshot: { id: "shot-1", territory_id: "city-1", status: "approved", owner_telegram_id: 9001, is_government: 0 },
  });
  const result = await h.deleteScreenshot({}, h.env, "shot-1");
  assert.deepEqual(result.body, { ok: true });
  const deletion = h.calls.sql.find(query => query.method === "run" && query.sql.includes("DELETE FROM screenshots"));
  assert.ok(deletion);
  assert.match(deletion.sql, /u.status='verified'/);
  assert.match(deletion.sql, /COALESCE\(t.is_government,0\)<>1/);
  assert.match(deletion.sql, /territory_managers tm WHERE tm.territory_id=t.id/);
  assert.deepEqual(deletion.values, ["shot-1", 44, 0, 44, 44]);
});

test("screenshot deletion fails closed when manager rights disappear before DELETE", async () => {
  const roles = [true, false];
  const h = harness({
    isManager: () => roles.shift() ?? false,
    changes: 0,
    screenshot: { id: "shot-1", territory_id: "city-1", status: "approved", owner_telegram_id: 9001, is_government: 0 },
  });
  const result = await h.deleteScreenshot({}, h.env, "shot-1");
  assert.equal(result.status, 409);
  assert.match(result.body.error, /Права доступа изменились/);
});

test("Telegram screenshot moderation rechecks manager rights in the callback update", async () => {
  const h = harness({
    role: "user",
    isManager: true,
    screenshot: { id: "shot-1", territory_id: "city-1", telegram_id: 44, status: "pending", requested_by_id: 99 },
  });
  const result = await h.handleScreenshotCallback(h.env, {
    id: "callback-2", data: "screenshot_ok:shot-1",
    from: { id: 44, username: "reviewer" }, message: { chat: { id: 9001 }, message_id: 78 },
  });
  assert.equal(result.body.ok, true);
  const update = h.calls.sql.find(query => query.method === "run" && query.sql.includes("UPDATE screenshots"));
  assert.ok(update);
  assert.match(update.sql, /territory_managers tm WHERE tm.territory_id=t.id/);
  assert.deepEqual(update.values.slice(3), ["shot-1", 44, 0, 44]);
  assert.deepEqual(h.calls.roleLookups[0], [h.env, "44", "reviewer"]);
});


test("Telegram screenshot callback does not grant moderation to a former territory requester", async () => {
  const h = harness({
    role: "user",
    isManager: false,
    screenshot: { id: "shot-1", territory_id: "city-1", status: "pending", requested_by_id: 99 },
  });
  const result = await h.handleScreenshotCallback(h.env, {
    id: "callback-former-requester", data: "screenshot_no:shot-1",
    from: { id: 99, username: "former-requester" },
    message: { chat: { id: 9001 }, message_id: 79 },
  });
  assert.equal(result.body.ok, true);
  assert.equal(h.calls.telegram[0][1], "answerCallbackQuery");
  assert.equal(h.calls.telegram[0][2].show_alert, true);
  assert.equal(h.calls.sql.some(x => x.method === "run"), false);
});

test("Telegram screenshot callback SQL relies only on main-inspector or current-manager authorization", async () => {
  const h = harness({
    role: "user",
    isManager: true,
    screenshot: { id: "shot-1", territory_id: "city-1", status: "pending", requested_by_id: 99 },
  });
  await h.handleScreenshotCallback(h.env, {
    id: "callback-current-manager", data: "screenshot_ok:shot-1",
    from: { id: 44, username: "reviewer" },
    message: { chat: { id: 9001 }, message_id: 80 },
  });
  const update = h.calls.sql.find(query => query.method === "run" && query.sql.includes("UPDATE screenshots"));
  assert.ok(update);
  assert.doesNotMatch(update.sql, /requested_by_id/);
  assert.deepEqual(update.values.slice(3), ["shot-1", 44, 0, 44]);
});


test("Telegram screenshot callback rejects an account with an active deletion lock", async () => {
  const h = harness({
    role: "main_inspector",
    isManager: false,
    deletionLock: { locked: 1 },
  });
  const result = await h.handleScreenshotCallback(h.env, {
    id: "callback-deleting-account", data: "screenshot_ok:shot-1",
    from: { id: 44, username: "reviewer" },
    message: { chat: { id: 9001 }, message_id: 81 },
  });
  assert.equal(result.body.ok, true);
  assert.equal(h.calls.telegram[0][1], "answerCallbackQuery");
  assert.match(h.calls.telegram[0][2].text, /процессе удаления/);
  assert.equal(h.calls.telegram[0][2].show_alert, true);
  assert.equal(h.calls.sql.some(x => x.method === "run"), false);
  assert.equal(h.calls.roleLookups.length, 0);
});

test("Telegram screenshot callback rechecks deletion lock atomically with moderation", async () => {
  const h = harness({
    role: "main_inspector",
    isManager: false,
  });
  await h.handleScreenshotCallback(h.env, {
    id: "callback-lock-race", data: "screenshot_ok:shot-1",
    from: { id: 44, username: "reviewer" },
    message: { chat: { id: 9001 }, message_id: 82 },
  });
  const update = h.calls.sql.find(query => query.method === "run" && query.sql.includes("UPDATE screenshots"));
  assert.ok(update);
  assert.match(update.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks WHERE telegram_id=\?/);
  assert.deepEqual(update.values.slice(3), ["shot-1", 44, 1, 44]);
});


test("screenshot image responses are never cached beyond a moderation or deletion change", async () => {
  const cached = harness({ screenshot: {
    id: "shot-1", status: "approved", file_id: "file-1", image_data: btoa("jpeg-bytes"),
  } });
  const cachedResponse = await cached.serveScreenshot({}, cached.env, "shot-1");
  assert.equal(cachedResponse.headers.get("Cache-Control"), "no-store");

  const uncached = harness({ screenshot: {
    id: "shot-2", status: "approved", file_id: "file-2", image_data: null,
  } });
  const uncachedResponse = await uncached.serveScreenshot({}, uncached.env, "shot-2");
  assert.equal(uncachedResponse.headers.get("Cache-Control"), "no-store");
});


test("HTTP screenshot moderation rechecks the actor deletion lock in the UPDATE", async () => {
  const h = harness({ role: "user", isManager: true });
  const result = await h.moderateScreenshot({ json: async () => ({ approve: true }) }, h.env, "shot-1");
  assert.equal(result.body.ok, true);
  const update = h.calls.sql.find(query => query.method === "run" && query.sql.includes("UPDATE screenshots"));
  assert.ok(update);
  assert.ok(update.sql.includes("NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)"));
  assert.deepEqual(update.values.slice(3), ["shot-1", 44, 0, 44]);
});

test("approved screenshot deletion rechecks the actor deletion lock in the DELETE", async () => {
  const h = harness({
    role: "user",
    isManager: true,
    screenshot: { id: "shot-1", territory_id: "city-1", status: "approved", owner_telegram_id: 9001, is_government: 0 },
  });
  const result = await h.deleteScreenshot({}, h.env, "shot-1");
  assert.deepEqual(result.body, { ok: true });
  const deletion = h.calls.sql.find(query => query.method === "run" && query.sql.includes("DELETE FROM screenshots"));
  assert.ok(deletion);
  assert.ok(deletion.sql.includes("NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)"));
  assert.deepEqual(deletion.values, ["shot-1", 44, 0, 44, 44]);
});

test("a screenshot author can delete their own screenshot even on a government territory", async () => {
  const h = harness({
    role: "user",
    isManager: false,
    screenshot: { id: "shot-1", territory_id: "city-1", telegram_id: 44, status: "approved", is_government: 1 },
  });
  const result = await h.deleteScreenshot({}, h.env, "shot-1");
  assert.deepEqual(result.body, { ok: true });
  const deletion = h.calls.sql.find(query => query.method === "run" && query.sql.includes("DELETE FROM screenshots"));
  assert.ok(deletion);
  assert.match(deletion.sql, /screenshots\.telegram_id=\?/);
  assert.deepEqual(deletion.values, ["shot-1", 44, 0, 44, 44]);
});

function screenshotUploadRequest() {
  const form = new FormData();
  form.set("territoryId", "city-1");
  form.set("photo", new File([new Uint8Array([1, 2, 3])], "screenshot.jpg", { type: "image/jpeg" }));
  return new Request("https://voxygen.test/api/screenshots", { method: "POST", body: form });
}

test("territory residents may submit screenshots for manager approval", async () => {
  const h = harness({ role: "user", isManager: false, membership: true });
  const result = await h.uploadScreenshot(screenshotUploadRequest(), h.env);
  assert.equal(result.body.ok, true);
  assert.equal(result.body.screenshot.status, "pending");
  assert.equal(h.calls.multipart[0][1], "sendPhoto");
});

test("territory managers may publish their own screenshots without messaging themselves", async () => {
  const h = harness({ role: "user", isManager: true, membership: false });
  const result = await h.uploadScreenshot(screenshotUploadRequest(), h.env);
  assert.equal(result.body.ok, true);
  assert.equal(result.body.screenshot.status, "approved");
  assert.equal(h.calls.multipart.length, 0);
  assert.equal(h.calls.telegram.length, 0);
  assert.equal(h.calls.photoNotifications.length, 1);
  assert.equal(h.calls.notifications.length, 0);
  assert.equal(h.calls.photoNotifications[0][4], 44);
  assert.equal(h.calls.photoNotifications[0][2].type, 'image/jpeg');
});

test("non-residents cannot submit screenshots to an ordinary territory", async () => {
  const h = harness({ role: "user", isManager: false, membership: false });
  const result = await h.uploadScreenshot(screenshotUploadRequest(), h.env);
  assert.equal(result.status, 403);
  assert.equal(h.calls.telegram.length, 0);
});

test("only the main inspector may upload directly approved government screenshots", async () => {
  const denied = harness({
    role: "user",
    isManager: false,
    territory: { id: "city-1", name: "Government", owner_telegram_id: null, is_government: 1 },
  });
  const deniedResult = await denied.uploadScreenshot(screenshotUploadRequest(), denied.env);
  assert.equal(deniedResult.status, 403);
  assert.equal(denied.calls.sql.some(query => query.sql.includes("INSERT INTO screenshots")), false);

  const allowed = harness({
    role: "main_inspector",
    isManager: false,
    territory: { id: "city-1", name: "Government", owner_telegram_id: null, is_government: 1 },
  });
  const allowedResult = await allowed.uploadScreenshot(screenshotUploadRequest(), allowed.env);
  assert.equal(allowedResult.body.ok, true);
  assert.equal(allowedResult.body.screenshot.status, "approved");
  assert.equal(allowed.calls.telegram.length, 0);
});

test("approved founder screenshots do not message the uploader and notify subscribed territory members", async () => {
  const h = harness({
    territory: { id: "city-1", name: "§aNorth", owner_telegram_id: 44, is_government: 0 },
    managers: [{ telegram_id: 44 }],
    role: "user",
  });
  const form = new FormData();
  form.append("territoryId", "city-1");
  form.append("photo", new File([new Uint8Array([1, 2, 3])], "screenshot.jpg", { type: "image/jpeg" }));
  const result = await h.uploadScreenshot({ formData: async () => form }, h.env);

  assert.equal(result.body.ok, true);
  assert.equal(result.body.screenshot.status, "approved");
  assert.equal(h.calls.multipart.length, 0);
  assert.equal(h.calls.telegram.length, 0);
  assert.equal(h.calls.notifications.length, 1);
  const [, territoryId, message, excludedUploader] = h.calls.notifications[0];
  assert.equal(territoryId, "city-1");
  assert.match(message, /Новый скриншот/);
  assert.match(message, /North/);
  assert.doesNotMatch(message, /§a/);
  assert.equal(excludedUploader, 44);
  assert.equal(h.calls.photoNotifications.length, 1);
  assert.equal(h.calls.notifications.length, 0);
  assert.equal(h.calls.photoNotifications[0][1], "city-1");
  assert.equal(h.calls.photoNotifications[0][2].type, "image/jpeg");
  assert.match(h.calls.photoNotifications[0][3], /Новый скриншот/);
  assert.doesNotMatch(h.calls.photoNotifications[0][3], /§a/);
  assert.deepEqual(h.calls.photoNotifications[0][4], 44);
  assert.deepEqual(h.calls.photoNotifications[0][5], { filename: "screenshot.jpg", parse_mode: "HTML" });
  assert.ok(h.calls.sql.some(call => call.method === "run" && call.sql.includes("INSERT INTO screenshots")));
});

test("HTTP screenshot approval broadcasts the Telegram photo file ID to opted-in residents only", async () => {
  const h = harness({
    screenshot: {
      id: "shot-1", territory_id: "city-1", telegram_id: 44, telegram_username: "reviewer",
      author_mc_nickname: "§bPlayer", territory_name: "§aNorth", status: "pending", file_id: "file-1",
    },
    role: "user",
    isManager: true,
  });
  const result = await h.moderateScreenshot({ json: async () => ({ approve: true }) }, h.env, "shot-1");

  assert.equal(result.body.ok, true);
  assert.equal(h.calls.photoNotifications.length, 1);
  const [, territoryId, photo, caption, excludedUploader, options] = h.calls.photoNotifications[0];
  assert.equal(territoryId, "city-1");
  assert.equal(photo, "file-1");
  assert.match(caption, /Скриншот добавлен/);
  assert.match(caption, /North/);
  assert.match(caption, /Player/);
  assert.doesNotMatch(caption, /§[ab]/);
  assert.equal(excludedUploader, 44);
  assert.deepEqual(options, { parse_mode: "HTML", residentsOnly: true });
});

test("Telegram screenshot approval broadcasts the photo after removing moderation buttons", async () => {
  const h = harness({
    screenshot: {
      id: "shot-1", territory_id: "city-1", telegram_id: 44, telegram_username: "reviewer",
      author_mc_nickname: "§bPlayer", territory_name: "§aNorth", status: "pending", file_id: "file-1",
    },
    role: "user",
    isManager: true,
  });
  const result = await h.handleScreenshotCallback(h.env, {
    id: "callback-approved-photo",
    data: "screenshot_ok:shot-1",
    from: { id: 1001, username: "manager" },
    message: { chat: { id: 1001 }, message_id: 55 },
  });

  assert.equal(result.body.ok, true);
  assert.equal(h.calls.photoNotifications.length, 1);
  assert.equal(h.calls.photoNotifications[0][2], "file-1");
  assert.equal(h.calls.photoNotifications[0][4], 44);
  assert.deepEqual(h.calls.photoNotifications[0][5], { parse_mode: "HTML", residentsOnly: true });
  assert.ok(h.calls.telegram.some(call => call[1] === "editMessageReplyMarkup"));
});
