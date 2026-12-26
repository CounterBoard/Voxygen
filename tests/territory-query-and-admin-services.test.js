import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const managerReads = await readFile(new URL("../bot/src/features/territories/manager-read-service.js", import.meta.url), "utf8");
const metrics = await readFile(new URL("../bot/src/features/territories/metrics-service.js", import.meta.url), "utf8");
const administration = await readFile(new URL("../bot/src/features/territories/administration-service.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../bot/src/worker.js", import.meta.url), "utf8");
const accountCleanup = await readFile(new URL("../bot/src/features/admin-tools/account-cleanup-service.js", import.meta.url), "utf8");
const identityTransfer = await readFile(new URL("../bot/src/features/users/identity-transfer-service.js", import.meta.url), "utf8");
const eventsSchema = await readFile(new URL("../bot/src/db/initializers/events-schema.js", import.meta.url), "utf8");

test("territory manager reads preserve approved-city filtering, deterministic order and owner-first deduplication", () => {
  assert.ok(managerReads.includes("status='approved'"));
  assert.ok(managerReads.includes("ORDER BY tm.granted_at ASC"));
  assert.ok(managerReads.includes("role:'founder'"));
  assert.ok(managerReads.includes("!result.some(x=>String(x.telegram_id)===String(r.telegram_id))"));
  assert.ok(managerReads.includes("ORDER BY t.created_at ASC"));
  assert.ok(managerReads.includes("t.owner_telegram_id=? OR EXISTS"));
});

test("territory score calculation preserves resident weighting and recent-history weighting", () => {
  assert.ok(metrics.includes("ORDER BY created_at DESC,id DESC"));
  assert.ok(metrics.includes("String(r.role||'user')==='resident' ? (1/3) : 1"));
  assert.ok(metrics.includes("weighted(inspectors.results||[], 2)"));
  assert.ok(metrics.includes("weighted(players.results||[], 5)"));
  assert.ok(metrics.includes("votes: (players.results||[]).length"));
});

test("territory deletion preserves event payloads with only a territory-name snapshot and cleans territory relations", () => {
  const start = administration.indexOf("async function deleteTerritory");
  const end = administration.indexOf("  return {", start);
  const handler = administration.slice(start, end);
  assert.ok(start >= 0 && end > start);
  for (const statement of [
    "DELETE FROM manager_change_votes",
    "DELETE FROM manager_change_requests",
    "DELETE FROM territory_approval_sessions",
    "DELETE FROM territory_notification_preferences WHERE territory_id=?",
    "UPDATE events SET territory_id=NULL,place=?,updated_at=? WHERE territory_id=?",
    "DELETE FROM city_memberships",
    "DELETE FROM territory_managers",
    "DELETE FROM city_invites WHERE territory_id=?",
    "DELETE FROM comment_replies WHERE comment_id IN (SELECT id FROM comments WHERE territory_id=?)",
    "DELETE FROM comments WHERE territory_id=?",
    "DELETE FROM ratings WHERE territory_id=?",
    "DELETE FROM inspector_ratings WHERE territory_id=?",
    "DELETE FROM screenshots WHERE territory_id=?",
    "DELETE FROM achievement_awards WHERE territory_id=?",
    "DELETE FROM territory_awards WHERE territory_id=?",
    "DELETE FROM gem_spend_log WHERE territory_id=?",
    "DELETE FROM financial_operations WHERE target_id=?",
    "DELETE FROM city_treasury WHERE territory_id=?",
    "DELETE FROM city_items",
    "DELETE FROM city_customization",
    "DELETE FROM territories",
  ]) assert.ok(handler.includes(statement), "missing territory deletion cleanup: " + statement);
  assert.ok(handler.includes("await env.DB.batch(["));
  const territoryCleanup = handler.indexOf("DELETE FROM territories");
  assert.ok(territoryCleanup >= 0, "the territory itself is deleted");
  assert.ok(!handler.includes("DELETE FROM event_reminders"),
    "event reminders survive territory deletion");
  assert.ok(!handler.includes("DELETE FROM events"),
    "events survive territory deletion with all stored values");
  assert.ok(!handler.includes("DELETE FROM event_create_requests"),
    "creation request keys remain temporarily for the 30-day idempotency window");
  assert.ok(worker.includes("deleteTerritory,"));
  assert.match(worker, /createTerritoryAdministrationService\(\{[\s\S]*?ensureEventsTables,/);
});


test("account deletion keeps authored content and events, deletes ratings and detaches event creator identity", () => {
  assert.ok(accountCleanup.includes("UPDATE comments SET author_mc_nickname=COALESCE(author_mc_nickname,?)"));
  assert.ok(accountCleanup.includes("UPDATE screenshots SET author_mc_nickname=COALESCE(author_mc_nickname,?)"));
  assert.ok(accountCleanup.includes("UPDATE screenshots SET moderated_by=0 WHERE moderated_by=?"));
  for (const table of ["financial_operations","bank_transactions","gem_spend_log","visual_discount_operations"]) {
    assert.ok(accountCleanup.includes("DELETE FROM "+table), "account cleanup must remove account-owned rows from "+table);
  }
  assert.ok(accountCleanup.includes("DELETE FROM ratings WHERE telegram_id=?"));
  assert.ok(accountCleanup.includes("DELETE FROM inspector_ratings WHERE telegram_id=?"));
  assert.ok(accountCleanup.includes("UPDATE events SET created_by=0 WHERE created_by=?"));
  assert.ok(!accountCleanup.includes("DELETE FROM comments WHERE telegram_id=?"));
  assert.ok(!accountCleanup.includes("DELETE FROM screenshots WHERE telegram_id=?"));
  assert.ok(!accountCleanup.includes("DELETE FROM events WHERE created_by=?"));
  assert.ok(eventsSchema.includes("DROP TRIGGER IF EXISTS guard_events_deletion_lock_update"));
  assert.ok(eventsSchema.includes("WHERE telegram_id=NEW.created_by"));
});

test("identity transfer refuses a destination Telegram ID with retained author history", () => {
  assert.ok(identityTransfer.includes("has_comments"));
  assert.ok(identityTransfer.includes("has_replies"));
  assert.ok(identityTransfer.includes("has_screenshots"));
  assert.ok(identityTransfer.includes("has_events"));
  assert.ok(identityTransfer.includes("Перенос отменён без изменений"));
  for (const statement of [
    "DELETE FROM financial_operations WHERE telegram_id=?",
    "DELETE FROM territory_approval_sessions WHERE inspector_chat_id=?",
    "DELETE FROM bank_transactions WHERE actor_telegram_id=?",
    "UPDATE bank_transactions SET target_telegram_id=NULL,target_query='' WHERE target_telegram_id=? AND actor_telegram_id<>?",
    "DELETE FROM gem_spend_log WHERE telegram_id=?",
    "DELETE FROM visual_discount_operations WHERE actor_telegram_id=?",
    "UPDATE financial_operations SET telegram_id=? WHERE telegram_id=?",
    "UPDATE territory_approval_sessions SET inspector_chat_id=? WHERE inspector_chat_id=?",
    "UPDATE bank_transactions SET actor_telegram_id=? WHERE actor_telegram_id=?",
    "UPDATE bank_transactions SET target_telegram_id=? WHERE target_telegram_id=?",
    "UPDATE gem_spend_log SET telegram_id=? WHERE telegram_id=?",
    "UPDATE visual_discount_operations SET actor_telegram_id=? WHERE actor_telegram_id=?",
  ]) assert.ok(identityTransfer.includes(statement), "identity transfer must clean stale target or carry source operation references: "+statement);
});
