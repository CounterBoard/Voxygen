import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryScreenshotsService } from "../bot/src/features/territories/screenshots-service.js";

function harness(overrides = {}) {
  const calls = { sql: [], telegram: [], multipart: [], files: [], achievements: [], roleLookups: [], notifications: [], keyboardRemovals: [], ensured: 0, preferenceEnsured: 0 };
  const DB = {
    prepare(sql) {
      const statement = {
        sql: String(sql), values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.sql.push({ method: "first", sql: this.sql, values: this.values });
          if (this.sql.includes("FROM territories WHERE id=?")) return overrides.territory ?? { id: "city-1", name: "Test City", owner_telegram_id: 9001, is_government: 0 };
          if (this.sql.includes("FROM screenshots s") && this.sql.includes("WHERE s.id")) {
            return overrides.screenshot ?? {
              id: "shot-1", territory_id: "city-1", telegram_id: 44,
              status: "pending", file_id: "file-1", image_data: null,
              requested_by_id: 44, owner_telegram_id: 9001, is_government: 0,
            };
          }
          if (this.sql.includes("FROM account_deletion_locks")) return overrides.deletionLock ?? null;
          return overrides.firstResult ?? null;
        },
        async all() {
          calls.sql.push({ method: "all", sql: this.sql, values: this.values });
          if (this.sql.includes("screenshot_media_messages")) return { results: overrides.mediaMessageRows ?? [] };
          if (this.sql.includes("territory_notification_preferences")) return { results: overrides.notificationRows ?? [{ telegram_id: 777 }] };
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
    async batch(statements) {
      calls.sql.push({ method: "batch", statements: statements.map(item=>({sql:item.sql,values:item.values})) });
      return Promise.all(statements.map(statement=>statement.run()));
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
    telegram: async (...args) => { calls.telegram.push(args); if (overrides.telegram) return overrides.telegram(...args); return { response: { ok: true }, data: { ok: true, result: { file_path: "photos/screenshot.jpg" } } }; },
    telegramMultipart: async (...args) => { calls.multipart.push(args); if (overrides.telegramMultipart) return overrides.telegramMultipart(...args); return { response: { ok: true }, data: { ok: true, result: { message_id: 555, photo: [{ file_id: "photo-file-id", file_unique_id: "photo-unique-id" }] } } }; },
    telegramFile: async (...args) => { calls.files.push(args); return new Response("telegram-image", { status: 200, headers: { "Content-Type": "image/jpeg" } }); },
    evaluateAchievementsForTerritory: async (...args) => { calls.achievements.push(args); },
    ensureUserPreferenceTables: async () => { calls.preferenceEnsured += 1; },
    sendTerritoryNotificationToUser: overrides.sendTerritoryNotificationToUser ?? (async (...args) => { calls.notifications.push(args); return true; }),
    saveScreenshotWithMediaMessages: async (env, screenshotStatement, screenshotId, messages) => {
      const statements=[screenshotStatement,...messages.map(message=>env.DB.prepare(`
        INSERT OR IGNORE INTO screenshot_media_messages(screenshot_id,chat_id,message_id,kind,created_at)
        VALUES(?,?,?,?,?)
      `).bind(screenshotId,message.chatId,message.messageId,message.kind,Date.now()))];
      await env.DB.batch(statements);
      return messages;
    },
    removeScreenshotModerationButtons: async (env,screenshotId,extraMessages=[]) => {
      calls.keyboardRemovals.push({screenshotId,extraMessages});
      return {attempted:(overrides.mediaMessageRows||[]).length+extraMessages.length,cleared:(overrides.mediaMessageRows||[]).length+extraMessages.length,failed:0};
    },
    deleteScreenshotMediaMessages: async (env,screenshotId) => {
      const rows=await env.DB.prepare("SELECT chat_id,message_id,kind FROM screenshot_media_messages WHERE screenshot_id=?").bind(screenshotId).all();
      const deleted=[];
      for(const row of rows.results||[]){
        const result=await env.DB.prepare("DELETE FROM screenshot_media_messages WHERE screenshot_id=? AND chat_id=? AND message_id=?").bind(screenshotId,row.chat_id,row.message_id).run();
        deleted.push(result);
      }
      await env.DB.prepare("DELETE FROM screenshot_media_messages WHERE screenshot_id=?").bind(screenshotId).run();
      return deleted;
    },
    deleteTelegramScreenshotMessages: async (env,messages) => { calls.mediaDeletes=(calls.mediaDeletes||[]).concat(messages); return {attempted:messages.length,deleted:messages.length,failed:0}; },
    json: (body, status = 200) => ({ body, status }),
    withCors: response => response,
  });
  return { ...service, DB, calls, env: { DB, BOT_TOKEN: "test-token", SCREENSHOT_STORAGE_CHAT_ID: overrides.storageChatId ?? "-1001234567890" } };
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
  assert.equal(h.calls.keyboardRemovals.length, 1, "all tracked manager copies lose stale moderation controls after approval too");
});

test("HTTP rejection retains the screenshot and removes moderation controls from tracked copies", async () => {
  const h = harness({ screenshot: {
    id: "shot-1", territory_id: "city-1", telegram_id: 44,
    status: "pending", file_id: "telegram-file-id", image_data: "legacy-base64",
    territory_name: "Test City", owner_telegram_id: 9001,
  }, mediaMessageRows: [
    {chat_id:"9001",message_id:77,kind:"moderation"},
    {chat_id:"9002",message_id:78,kind:"moderation"},
    {chat_id:"-100123",message_id:79,kind:"storage"},
  ] });
  const result = await h.moderateScreenshot({ json: async () => ({ approve: false }) }, h.env, "shot-1");
  assert.equal(result.body.ok, true);
  assert.equal(result.body.status, "rejected");
  assert.ok(h.calls.sql.some(query => query.method === "run" && query.sql.includes("UPDATE screenshots") && query.values[0] === "rejected"));
  assert.equal(h.calls.sql.some(query => query.method === "run" && query.sql.includes("DELETE FROM screenshots")), false);
  assert.equal(h.calls.keyboardRemovals.length, 1);
  assert.equal(h.calls.keyboardRemovals[0].screenshotId, "shot-1");
  assert.deepEqual(h.calls.keyboardRemovals[0].extraMessages, []);
  assert.equal(h.calls.achievements.length, 0);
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

test("government screenshot deletion allows its author and main inspector, but not unrelated users", async () => {
  const author = harness({ role: "user", isManager: false, screenshot: {
    id: "shot-1", territory_id: "city-1", telegram_id: 44, status: "approved",
    owner_telegram_id: 9001, is_government: 1,
  } });
  const authorResult = await author.deleteScreenshot({}, author.env, "shot-1");
  assert.deepEqual(authorResult.body, { ok: true });
  const authorDelete = author.calls.sql.find(query => query.method === "run" && query.sql.includes("DELETE FROM screenshots"));
  assert.match(authorDelete.sql, /screenshots\.telegram_id=\?/);
  assert.deepEqual(authorDelete.values, ["shot-1", 44, 0, 44, 44]);

  const unrelated = harness({ role: "user", isManager: false, screenshot: {
    id: "shot-1", territory_id: "city-1", telegram_id: 99, status: "approved",
    owner_telegram_id: 9001, is_government: 1,
  } });
  const result = await unrelated.deleteScreenshot({}, unrelated.env, "shot-1");
  assert.equal(result.status, 403);
  assert.equal(unrelated.calls.sql.some(x => x.method === "run"), false);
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

test("invalid legacy screenshot payload falls back to Telegram file delivery", async () => {
  const h = harness({ screenshot: {
    id: "shot-invalid-cache", status: "approved", file_id: "file-valid",
    image_data: "%%%not-valid-base64%%%",
  } });
  const response = await h.serveScreenshot({}, h.env, "shot-invalid-cache");
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "telegram-image");
  assert.equal(h.calls.telegram[0][1], "getFile");
  assert.equal(h.calls.telegram[0][2].file_id, "file-valid");
  assert.equal(h.calls.files.length, 1);
});

test("approved screenshot delivery returns 404 when Telegram cannot resolve its file_id", async () => {
  const h = harness({
    screenshot: {
      id: "shot-unavailable", status: "approved", file_id: "expired-file-id",
      image_data: null,
    },
    telegram: async () => ({
      response: { ok: false, status: 400 },
      data: { ok: false, description: "Bad Request: wrong file identifier" },
    }),
  });
  const response = await h.serveScreenshot({}, h.env, "shot-unavailable");
  assert.equal(response.status, 404);
  assert.equal(await response.text(), "Telegram file not found");
  assert.equal(h.calls.files.length, 0);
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
    screenshot: { id: "shot-1", territory_id: "city-1", telegram_id: 99, status: "pending", file_id: "file-1" },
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

test("screenshot authors can delete their own approved screenshot without manager privileges", async () => {
  const h = harness({
    role: "user",
    isManager: false,
    screenshot: { id: "shot-1", territory_id: "city-1", telegram_id: 44, status: "approved", owner_telegram_id: 9001, is_government: 0 },
  });
  const result = await h.deleteScreenshot({}, h.env, "shot-1");
  assert.deepEqual(result.body, { ok: true });
  const deletion = h.calls.sql.find(query => query.method === "run" && query.sql.includes("DELETE FROM screenshots"));
  assert.match(deletion.sql, /screenshots\.telegram_id=\?/);
  assert.deepEqual(deletion.values, ["shot-1", 44, 0, 44, 44]);
});

test("a screenshot author cannot delete another user's screenshot without manager or inspector rights", async () => {
  const h = harness({
    role: "user",
    isManager: false,
    screenshot: { id: "shot-1", territory_id: "city-1", telegram_id: 99, status: "approved", owner_telegram_id: 9001, is_government: 0 },
  });
  const result = await h.deleteScreenshot({}, h.env, "shot-1");
  assert.equal(result.status, 403);
  assert.equal(h.calls.sql.some(query => query.method === "run" && query.sql.includes("DELETE FROM screenshots")), false);
});



test("verified territory founders and mayors publish directly using the private Telegram storage channel and notify eligible subscribers by file_id", async () => {
  const h = harness({ role: "user", isManager: true, notificationRows: [{ telegram_id: 777 }] });
  const form = new FormData();
  form.set("territoryId", "city-1");
  form.set("photo", new File([new Uint8Array([1, 2, 3])], "shot.jpg", { type: "image/jpeg" }));
  const result = await h.uploadScreenshot({ formData: async () => form }, h.env);
  assert.equal(result.body.ok, true);
  assert.equal(result.body.screenshot.status, "approved");
  assert.ok(h.calls.sql.some(query => query.method === "run" && query.sql.includes("INSERT INTO screenshots")));
  assert.equal(h.calls.multipart.length, 1, "direct publication uploads once to storage, never to the author");
  const storageForm = h.calls.multipart[0][2];
  assert.equal(h.calls.multipart[0][1], "sendPhoto");
  assert.equal(storageForm.get("chat_id"), "-1001234567890");
  assert.ok(storageForm.get("photo") instanceof File);
  assert.equal(h.calls.preferenceEnsured, 1);
  assert.equal(h.calls.notifications.length, 1);
  assert.deepEqual(h.calls.notifications[0].slice(1, 3), ["city-1", 777]);
  assert.equal(h.calls.notifications[0][3], "📷 Новый скрин территории Test City\n👤 @reviewer");
  assert.deepEqual(h.calls.notifications[0][4], { parse_mode: "HTML", photo: "photo-file-id" });
  const storedScreenshot = h.calls.sql.find(query => query.method === "run" && query.sql.includes("INSERT INTO screenshots"));
  assert.equal(storedScreenshot.values[5], "photo-file-id");
  assert.equal(storedScreenshot.values[6], "photo-unique-id");
  assert.equal(storedScreenshot.values[7], "approved");
  assert.equal(storedScreenshot.values[8], null, "new direct uploads must not consume D1 image storage");
  const storageMediaRef=h.calls.sql.find(query=>query.method==="run"&&query.sql.includes("INSERT OR IGNORE INTO screenshot_media_messages"));
  assert.ok(storageMediaRef,"the storage-channel source message must be tracked");
  assert.equal(storageMediaRef.values[0],result.body.screenshot.id);
  assert.deepEqual(storageMediaRef.values.slice(1,4),["-1001234567890",555,"storage"]);
  const preferenceQuery = h.calls.sql.find(query => query.method === "all" && query.sql.includes("territory_notification_preferences"));
  assert.deepEqual(preferenceQuery.values, ["city-1", 44]);
  assert.ok(preferenceQuery.sql.includes("EXISTS(SELECT 1 FROM city_memberships cm"));
  assert.ok(preferenceQuery.sql.includes("EXISTS(SELECT 1 FROM territory_managers tm"));
  assert.ok(preferenceQuery.sql.includes("AND NOT ("));
  assert.ok(preferenceQuery.sql.includes("p.telegram_id=t.owner_telegram_id"));
  assert.equal(h.calls.telegram.some(call => call[1] === "getFile"), false);
  assert.equal(h.calls.files.length, 0);
});

test("direct publication fails closed when the screenshot storage channel is not configured", async () => {
  const h = harness({ role: "user", isManager: true, storageChatId: "" });
  const form = new FormData();
  form.set("territoryId", "city-1");
  form.set("photo", new File([new Uint8Array([1, 2, 3])], "shot.jpg", { type: "image/jpeg" }));
  const result = await h.uploadScreenshot({ formData: async () => form }, h.env);
  assert.equal(result.status, 503);
  assert.equal(h.calls.multipart.length, 0);
  assert.equal(h.calls.sql.some(query => query.method === "run" && query.sql.includes("INSERT INTO screenshots")), false);
});

test("direct publication does not create an approved row when Telegram storage upload fails", async () => {
  const h = harness({
    role: "user",
    isManager: true,
    telegramMultipart: async () => ({ response: { ok: false, status: 403 }, data: { ok: false, description: "not enough rights" } }),
  });
  const form = new FormData();
  form.set("territoryId", "city-1");
  form.set("photo", new File([new Uint8Array([1, 2, 3])], "shot.jpg", { type: "image/jpeg" }));
  const result = await h.uploadScreenshot({ formData: async () => form }, h.env);
  assert.equal(result.status, 502);
  assert.equal(h.calls.sql.some(query => query.method === "run" && query.sql.includes("INSERT INTO screenshots")), false);
  assert.equal(h.calls.notifications.length, 0);
});

test("direct publication fails closed when Telegram accepts the upload without returning a reusable file_id", async () => {
  const h = harness({
    role: "user",
    isManager: true,
    telegramMultipart: async () => ({ response: { ok: true }, data: { ok: true, result: { photo: [] } } }),
  });
  const form = new FormData();
  form.set("territoryId", "city-1");
  form.set("photo", new File([new Uint8Array([1, 2, 3])], "shot.jpg", { type: "image/jpeg" }));
  const result = await h.uploadScreenshot({ formData: async () => form }, h.env);
  assert.equal(result.status, 502);
  assert.equal(h.calls.sql.some(query => query.method === "run" && query.sql.includes("INSERT INTO screenshots")), false);
});

test("direct founder screenshot upload schedules subscriber delivery without waiting for Telegram", async () => {
  let releaseNotification;
  const notificationPending = new Promise(resolve => { releaseNotification = resolve; });
  const h = harness({
    role: "user",
    isManager: true,
    notificationRows: [{ telegram_id: 777 }],
    sendTerritoryNotificationToUser: () => notificationPending,
  });
  const form = new FormData();
  form.set("territoryId", "city-1");
  form.set("photo", new File([new Uint8Array([1, 2, 3])], "shot.jpg", { type: "image/jpeg" }));
  const scheduled = [];
  const result = await h.uploadScreenshot({ formData: async () => form }, h.env, { waitUntil: promise => scheduled.push(promise) });
  assert.equal(result.body.ok, true);
  assert.equal(scheduled.length, 1);
  releaseNotification(true);
  await scheduled[0];
});

test("inspectors including the main inspector need approval for ordinary territories but may upload directly to state territories", async () => {
  const h = harness({
    role: "inspector",
    isManager: false,
    territory: { id: "city-1", name: "Test City", owner_telegram_id: 9001, is_government: 1 },
  });
  const form = new FormData();
  form.set("territoryId", "city-1");
  form.set("photo", new File([new Uint8Array([1, 2, 3])], "shot.jpg", { type: "image/jpeg" }));
  const result = await h.uploadScreenshot({ formData: async () => form }, h.env);
  assert.equal(result.body.screenshot.status, "approved");
  assert.equal(h.calls.multipart.length, 1, "government uploads use the storage channel");
  const stored = h.calls.sql.find(query => query.method === "run" && query.sql.includes("INSERT INTO screenshots"));
  assert.equal(stored.values[5], "photo-file-id");
  assert.equal(stored.values[7], "approved");
  assert.equal(stored.values[8], null);
  assert.equal(h.calls.notifications.length, 0, "government notification behavior stays unchanged");
});

test("inspector screenshot authors are marked for mint nickname presentation", async () => {
  const h = harness();
  const result = await h.getScreenshots({ url: "https://voxygen.test/api/screenshots?territoryId=city-1" }, h.env, new URL("https://voxygen.test/api/screenshots?territoryId=city-1"));
  assert.match(h.calls.sql[0].sql, /EXISTS\(SELECT 1 FROM inspectors i WHERE i.telegram_id=s.telegram_id\) AS is_inspector/);
  assert.equal(result.body.ok, true);
});
 
test("inspector and main-inspector uploads to ordinary territories require founder approval", async () => {
  for (const role of ["inspector", "main_inspector"]) {
    const h = harness({ role, isManager: false });
    const form = new FormData();
    form.set("territoryId", "city-1");
    form.set("photo", new File([new Uint8Array([1, 2, 3])], "shot.jpg", { type: "image/jpeg" }));
    const result = await h.uploadScreenshot({ formData: async () => form }, h.env);
    assert.equal(result.body.ok, true);
    assert.equal(result.body.screenshot.status, "pending");
    const insert = h.calls.sql.find(query => query.method === "run" && query.sql.includes("INSERT INTO screenshots"));
    assert.equal(insert.values[7], "pending");
    assert.equal(insert.values[8], null, "pending screenshots must also store only Telegram file references, never Base64 in D1");
    const mediaRef=h.calls.sql.find(query=>query.method==="run"&&query.sql.includes("INSERT OR IGNORE INTO screenshot_media_messages"));
    assert.ok(mediaRef,"pending moderation photo source must be tracked");
    assert.deepEqual(mediaRef.values.slice(1,4),["9001",555,"moderation"]);
    assert.ok(h.calls.multipart.some(call => call[1] === "sendPhoto"));
    assert.equal(h.calls.notifications.length, 0);
    assert.equal(h.calls.telegram.some(call => call[1] === "getFile"), false);
  }
});


test("pending screenshot upload records every manager-chat media copy", async () => {
  const managers=[{telegram_id:9001},{telegram_id:9002}];
  const h=harness({role:"inspector",isManager:false,managers});
  const form=new FormData();
  form.set("territoryId","city-1");
  form.set("photo",new File([new Uint8Array([1,2,3])],"shot.jpg",{type:"image/jpeg"}));
  const result=await h.uploadScreenshot({formData:async()=>form},h.env);
  assert.equal(result.body.ok,true);
  assert.equal(result.body.screenshot.status,"pending");
  assert.equal(h.calls.multipart.length,2);
  const refs=h.calls.sql.filter(query=>query.method==="run"&&query.sql.includes("INSERT OR IGNORE INTO screenshot_media_messages"));
  assert.equal(refs.length,2);
  assert.deepEqual(refs.map(ref=>ref.values.slice(1,4)).sort((a,b)=>a[0].localeCompare(b[0])),[
    ["9001",555,"moderation"],["9002",555,"moderation"],
  ]);
});

test("approved screenshot notifications include an ordinary resident author who subscribed", async () => {
  const h = harness({
    role: "user",
    isManager: true,
    screenshot: {
      id: "shot-1", territory_id: "city-1", telegram_id: 99, telegram_username: "@author",
      status: "pending", file_id: "approved-photo-id", image_data: null,
      territory_name: "Test City", requested_by_id: 99, owner_telegram_id: 9001,
    },
    notificationRows: [{ telegram_id: 777 }, { telegram_id: 99 }],
  });
  const result = await h.moderateScreenshot({ json: async () => ({ approve: true }) }, h.env, "shot-1");
  assert.equal(result.body.status, "approved");
  assert.equal(h.calls.notifications.length, 2);
  assert.deepEqual(h.calls.notifications.map(call => call[2]), [777, 99]);
  assert.equal(h.calls.notifications[0][3], "📷 Новый скрин территории Test City\n👤 @author");
  assert.deepEqual(h.calls.notifications[0][4], { parse_mode: "HTML", photo: "approved-photo-id" });
  const preferenceQuery = h.calls.sql.find(query => query.method === "all" && query.sql.includes("territory_notification_preferences"));
  assert.ok(preferenceQuery.sql.includes("EXISTS(SELECT 1 FROM city_memberships cm"));
  assert.ok(preferenceQuery.sql.includes("EXISTS(SELECT 1 FROM territory_managers tm"));
});

test("main inspector cannot approve their own pending screenshot", async () => {
  const h = harness({
    role: "main_inspector",
    isManager: false,
    screenshot: {
      id: "shot-1", territory_id: "city-1", telegram_id: 44,
      status: "pending", file_id: "file-1", territory_name: "Test City",
    },
  });
  const result = await h.moderateScreenshot({ json: async () => ({ approve: true }) }, h.env, "shot-1");
  assert.equal(result.status, 403);
  assert.match(result.body.error, /собственный скриншот/);
  assert.equal(h.calls.sql.some(query => query.method === "run" && query.sql.includes("UPDATE screenshots")), false);
});

test("Telegram rejection callback retains the screenshot and clears controls on all tracked copies", async () => {
  const h = harness({ screenshot: {
    id: "shot-1", territory_id: "city-1", telegram_id: 99,
    status: "pending", file_id: "telegram-file-id", image_data: "legacy-base64",
    territory_name: "Test City",
  }, mediaMessageRows: [
    {chat_id:"9001",message_id:78,kind:"moderation"},
    {chat_id:"9002",message_id:79,kind:"moderation"},
  ] });
  const result = await h.handleScreenshotCallback(h.env, {
    id: "callback-rejection", data: "screenshot_no:shot-1",
    from: { id: 44, username: "reviewer" },
    message: { chat: { id: 9001 }, message_id: 78 },
  });
  assert.equal(result.body.ok, true);
  assert.equal(h.calls.sql.some(query => query.method === "run" && query.sql.includes("DELETE FROM screenshots")), false);
  assert.equal(h.calls.keyboardRemovals.length, 1);
  assert.deepEqual(h.calls.keyboardRemovals[0].extraMessages, [{chatId:"9001",messageId:78}]);
  assert.equal(h.calls.achievements.length, 0);
});

test("Telegram approval callback broadcasts an approved screenshot to subscribers", async () => {
  const h = harness({
    role: "user",
    isManager: true,
    screenshot: {
      id: "shot-1", territory_id: "city-1", telegram_id: 99, telegram_username: "@author",
      status: "pending", file_id: "approved-photo-id", territory_name: "Test City",
    },
    notificationRows: [{ telegram_id: 777 }, { telegram_id: 99 }],
  });
  const result = await h.handleScreenshotCallback(h.env, {
    id: "callback-approval-notice", data: "screenshot_ok:shot-1",
    from: { id: 44, username: "reviewer" },
    message: { chat: { id: 9001 }, message_id: 78 },
  });
  assert.equal(result.body.ok, true);
  assert.equal(h.calls.notifications.length, 2);
  assert.equal(h.calls.notifications[0][3], "📷 Новый скрин территории Test City\n👤 @author");
  assert.deepEqual(h.calls.notifications[0][4], { parse_mode: "HTML", photo: "approved-photo-id" });
  assert.deepEqual(h.calls.notifications.map(call => call[2]), [777, 99]);
  assert.equal(h.calls.keyboardRemovals.length, 1);
  assert.deepEqual(h.calls.keyboardRemovals[0].extraMessages, [{chatId:"9001",messageId:78}]);
});
