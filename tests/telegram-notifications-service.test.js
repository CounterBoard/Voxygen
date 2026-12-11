import test from "node:test";
import assert from "node:assert/strict";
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

 
test("territory screenshot notifications can deliver an image with an HTML caption", () => {
  assert.ok(source.includes("options.photo"));
  assert.ok(source.includes("telegram(env, 'sendPhoto'"));
  assert.ok(source.includes("photo: options.photo, caption: text"));
  assert.ok(source.includes("await shouldReceiveTerritoryNotification(env, territoryId, telegramId)"));
});


test("screenshot subscriber notifications can upload the image to each opted-in recipient", () => {
  assert.ok(source.includes("if (options.photoFile)"));
  assert.ok(source.includes("form.append('photo', options.photoFile, 'screenshot.jpg')"));
  assert.ok(source.includes("telegramMultipart(env, 'sendPhoto', form)"));
  assert.ok(source.includes("await shouldReceiveTerritoryNotification(env, territoryId, telegramId)"));
});
