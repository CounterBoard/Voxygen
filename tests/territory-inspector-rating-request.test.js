import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryFeedbackService } from "../bot/src/features/territories/feedback-service.js";

function harness({ manager = true, inspectors = [{ telegram_id: "11" }, { telegram_id: "22" }], mainChatId = "11", territory = { id: "city-1", name: "North", coords: "X 10 / Z -20", owner_telegram_username: "founder", request_contact_username: "recruiter" }, telegramResults = [] } = {}) {
  const calls = { sends: [], sql: [] };
  const DB = {
    prepare(sql) {
      const query = { sql: String(sql), values: [] };
      return {
        bind(...values) { query.values = values; return this; },
        async first() { calls.sql.push(query); return query.sql.includes("FROM territories") ? territory : null; },
        async all() { calls.sql.push(query); return query.sql.includes("FROM inspectors") ? { results: inspectors } : { results: [] }; },
        async run() { calls.sql.push(query); return { meta: { changes: 1 } }; },
      };
    },
  };
  const service = createTerritoryFeedbackService({
    requireUser: async () => ({ user: { id: 7, username: "founder" } }),
    requireVerifiedUser: async () => ({ user: { id: 7, username: "founder" } }),
    isTerritoryManager: async () => manager,
    normalizeUsername: value => value ? `@${String(value).replace(/^@+/, "")}` : "",
    parseRequestCoords: value => { const match = String(value).match(/X\s*(-?\d+(?:\.\d+)?)\s*\/\s*Z\s*(-?\d+(?:\.\d+)?)/i); return match ? { x: Number(match[1]), z: Number(match[2]) } : null; },
    formatTerritoryCoords: value => String(value || "Координаты не указаны"),
    escapeHtml: value => String(value ?? "").replace(/§(?:#[0-9a-fA-F]{6}|[0-9a-fA-Fk-oK-OrR])/g, "").replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c])),
    telegram: async (_env, method, payload) => { calls.sends.push({ method, payload }); const result = telegramResults[calls.sends.length - 1]; return result || { response: { ok: true }, data: { ok: true } }; },
    json: (body, status = 200) => ({ body, status }),
  });
  return { ...service, DB, calls, env: { DB, INSPECTOR_CHAT_ID: mainChatId } };
}

const request = body => ({ json: async () => body });

test("inspector rating request requires a territory manager", async () => {
  const h = harness({ manager: false });
  const result = await h.requestInspectorRating(request({ territoryId: "city-1" }), h.env);
  assert.equal(result.status, 403);
  assert.equal(h.calls.sends.length, 0);
});

test("inspector rating request deduplicates inspector recipients and keeps contact/coordinates", async () => {
  const h = harness();
  const result = await h.requestInspectorRating(request({ territoryId: "city-1" }), h.env);
  assert.deepEqual(result.body, { ok: true, sent: 2, failed: 0 });
  assert.deepEqual(h.calls.sends.map(x => x.payload.chat_id), ["11", "22"]);
  assert.match(h.calls.sends[0].payload.text, /@recruiter/);
  assert.match(h.calls.sends[0].payload.text, /10 \/ -20/);
  assert.equal(h.calls.sends[0].method, "sendMessage");
});

test("inspector rating request sends actual line breaks and strips Minecraft city formatting", async () => {
  const h = harness({ territory: { id: "city-1", name: "§4§lGreg", coords: "X 10 / Z -20", owner_telegram_username: "founder", request_contact_username: "recruiter" } });
  await h.requestInspectorRating(request({ territoryId: "city-1" }), h.env);
  assert.equal(h.calls.sends[0].payload.text, "⭐ <b>Запрос на оценку города</b>\\n\\n🏙 <b>Greg</b>\\n👤 @recruiter\\n📍 <code>10 / -20</code>\\n\\nОснователь/мэр просит инспекторов оценить свой город в Voxygen");
});

test("inspector rating request reports partial Telegram delivery", async () => {
  const h = harness({ telegramResults: [{ response: { ok: false }, data: { ok: false } }, { response: { ok: true }, data: { ok: true } }] });
  const result = await h.requestInspectorRating(request({ territoryId: "city-1" }), h.env);
  assert.deepEqual(result.body, { ok: true, sent: 1, failed: 1 });
});

test("inspector rating request fails when no inspectors are configured", async () => {
  const h = harness({ inspectors: [], mainChatId: "" });
  const result = await h.requestInspectorRating(request({ territoryId: "city-1" }), h.env);
  assert.equal(result.status, 500);
  assert.match(result.body.error, /не настроены/);
});
