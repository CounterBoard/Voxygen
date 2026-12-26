import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const managerReads = await readFile(new URL("../bot/src/features/territories/manager-read-service.js", import.meta.url), "utf8");
const metrics = await readFile(new URL("../bot/src/features/territories/metrics-service.js", import.meta.url), "utf8");
const administration = await readFile(new URL("../bot/src/features/territories/administration-service.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../bot/src/worker.js", import.meta.url), "utf8");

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

test("territory deletion remains an inspector-only atomic batch with complete relation cleanup", () => {
  const start = administration.indexOf("async function deleteTerritory");
  const end = administration.indexOf("  return {", start);
  const handler = administration.slice(start, end);
  assert.ok(start >= 0 && end > start);
  for (const statement of [
    "DELETE FROM manager_change_votes",
    "DELETE FROM manager_change_requests",
    "DELETE FROM territory_approval_sessions",
    "DELETE FROM territory_notification_preferences WHERE territory_id=?",
    "DELETE FROM city_memberships",
    "DELETE FROM territory_managers",
    "DELETE FROM city_invites WHERE territory_id=?",
    "DELETE FROM event_reminders WHERE event_id IN (SELECT id FROM events WHERE territory_id=?)",
    "DELETE FROM events WHERE territory_id=?",
    "DELETE FROM comment_replies WHERE comment_id IN (SELECT id FROM comments WHERE territory_id=?)",
    "DELETE FROM comments WHERE territory_id=?",
    "DELETE FROM ratings WHERE territory_id=?",
    "DELETE FROM inspector_ratings WHERE territory_id=?",
    "DELETE FROM screenshots WHERE territory_id=?",
    "DELETE FROM achievement_awards WHERE territory_id=?",
    "DELETE FROM city_items",
    "DELETE FROM city_customization",
    "DELETE FROM territories",
  ]) assert.ok(handler.includes(statement), "missing territory deletion cleanup: " + statement);
  assert.ok(handler.includes("await env.DB.batch(["));
  const reminderCleanup = handler.indexOf("DELETE FROM event_reminders");
  const eventCleanup = handler.indexOf("DELETE FROM events");
  const territoryCleanup = handler.indexOf("DELETE FROM territories");
  assert.ok(reminderCleanup >= 0 && eventCleanup > reminderCleanup && territoryCleanup > eventCleanup,
    "event reminders and territory events are removed before the territory row");
  assert.ok(!handler.includes("DELETE FROM event_create_requests"),
    "creation request keys remain temporarily for the 30-day idempotency window");
  assert.ok(worker.includes("deleteTerritory,"));
  assert.match(worker, /createTerritoryAdministrationService\(\{[\s\S]*?ensureEventsTables,/);
});
