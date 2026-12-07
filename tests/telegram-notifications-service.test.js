import test from "node:test";
import assert from "node:assert/strict";
import { createTelegramNotificationsService } from "../bot/src/telegram/notifications.js";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../bot/src/telegram/notifications.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../bot/src/worker.js", import.meta.url), "utf8");

test("territory notifications preserve explicit preferences and default manager-only delivery", () => {
  assert.ok(source.includes("await ensureUserPreferenceTables(env)"));
  assert.ok(source.includes("async function isAccountDeletionLocked"));
  assert.ok(source.includes("if (await isAccountDeletionLocked(env, uid)) return false"));
  assert.ok(source.includes("if (explicit) return Number(explicit.enabled) === 1"));
  assert.ok(source.includes("if (await isTerritoryManager(env, tid, uid)) return true"));
  assert.ok(source.includes("return false"));
  assert.ok(source.includes("if (!options.reply_markup && !options.managersOnly)"));
  assert.ok(source.includes("await shouldReceiveTerritoryNotification(env, territoryId, recipient.telegram_id)"));
});

test("direct membership notices reach every current manager without preference filtering", () => {
  const start = source.indexOf("async function notifyTerritoryManagersDirect");
  const end = source.indexOf("async function notifyBankerOfPurchase", start);
  const direct = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(direct.includes("getTerritoryManagerRows(env, territoryId)"));
  assert.ok(direct.includes("telegram(env, 'sendMessage'"));
  assert.doesNotMatch(direct, /shouldReceiveTerritoryNotification/);
  assert.ok(direct.includes("await isAccountDeletionLocked(env, chatId)"));
});

test("purchase notifications use the configured banker and remain best-effort", () => {
  const start = source.indexOf("async function notifyBankerOfPurchase");
  const end = source.indexOf("  return {", start);
  const banker = source.slice(start, end);
  assert.ok(banker.includes("env.BANKER_TELEGRAM_ID"));
  assert.ok(banker.includes("Новая покупка в Voxygen"));
  assert.ok(banker.includes("Banker purchase notification error"));
  assert.ok(worker.includes("createTelegramNotificationsService"));
  assert.ok(worker.includes("notifyBankerOfPurchase,"));
});


test("territory photo notifications send one photo with caption to subscribed recipients and exclude the uploader", () => {
  assert.ok(source.includes("async function notifyTerritoryPhoto"));
  assert.ok(source.includes("form.append('photo', photo, options.filename || 'screenshot.jpg')"));
  assert.ok(source.includes("telegramMultipart(env, 'sendPhoto', form)"));
  assert.ok(source.includes("String(recipient.telegram_id) === String(excludeId)"));
  assert.ok(source.includes("await shouldReceiveTerritoryNotification(env, territoryId, recipient.telegram_id)"));
  assert.ok(source.includes("notifyTerritoryPhoto,"));
  assert.ok(worker.includes("notifyTerritoryPhoto,"));
  assert.ok(worker.includes("telegramMultipart,"));
});


function photoNotificationHarness() {
  const calls = { multipart: [], telegram: [], ensured: 0 };
  const DB = {
    prepare(sql) {
      const query = { sql: String(sql), values: [] };
      return {
        bind(...values) {
          query.values = values;
          return {
            async first() {
              if (query.sql.includes("account_deletion_locks")) return null;
              if (query.sql.includes("territory_notification_preferences")) {
                return Number(query.values[0]) === 200 ? { enabled: 1 } : null;
              }
              return null;
            },
            async all() {
              if (query.sql.includes("city_memberships")) return { results: [{ telegram_id: 200 }, { telegram_id: 300 }] };
              return { results: [] };
            },
          };
        },
      };
    },
  };
  const service = createTelegramNotificationsService({
    ensureUserPreferenceTables: async () => { calls.ensured += 1; },
    isTerritoryManager: async (_env, _territoryId, telegramId) => Number(telegramId) === 100,
    getTerritoryManagerRows: async () => [{ telegram_id: 100 }],
    telegram: async (...args) => { calls.telegram.push(args); return { response: { ok: true }, data: { ok: true } }; },
    telegramMultipart: async (...args) => { calls.multipart.push(args); return { response: { ok: true }, data: { ok: true } }; },
    escapeHtml: value => String(value ?? ""),
    formatTelegramNickname: value => String(value ?? ""),
  });
  return { ...service, calls, env: { DB } };
}

test("territory photo notifications send multipart images to managers and opted-in residents, excluding the uploader", async () => {
  const h = photoNotificationHarness();
  const file = new File([new Uint8Array([1, 2, 3])], "screenshot.jpg", { type: "image/jpeg" });
  const delivered = await h.notifyTerritoryPhoto(h.env, "city-1", file, "📷 <b>Скриншот добавлен</b>", 300, {
    filename: "screenshot.jpg",
    parse_mode: "HTML",
  });

  assert.equal(delivered, 2);
  assert.equal(h.calls.multipart.length, 2);
  assert.equal(h.calls.telegram.length, 0);
  const recipients = h.calls.multipart.map(([, method, form]) => {
    assert.equal(method, "sendPhoto");
    assert.equal(form.get("photo").type, "image/jpeg");
    assert.equal(form.get("caption"), "📷 <b>Скриншот добавлен</b>");
    assert.equal(form.get("parse_mode"), "HTML");
    return Number(form.get("chat_id"));
  }).sort((a, b) => a - b);
  assert.deepEqual(recipients, [100, 200]);
  assert.ok(h.calls.ensured >= 2);
});

test("approved screenshot file IDs are broadcast only to subscribed residents when managers already received moderation media", async () => {
  const h = photoNotificationHarness();
  const delivered = await h.notifyTerritoryPhoto(h.env, "city-1", "telegram-file-id", "📷 <b>Скриншот добавлен</b>", 300, {
    parse_mode: "HTML",
    residentsOnly: true,
  });

  assert.equal(delivered, 1);
  assert.equal(h.calls.multipart.length, 0);
  assert.equal(h.calls.telegram.length, 1);
  assert.equal(h.calls.telegram[0][1], "sendPhoto");
  assert.deepEqual(h.calls.telegram[0][2], {
    chat_id: 200,
    photo: "telegram-file-id",
    caption: "📷 <b>Скриншот добавлен</b>",
    parse_mode: "HTML",
  });
});
