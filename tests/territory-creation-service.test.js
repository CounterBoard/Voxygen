import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryCreationService } from "../bot/src/features/territories/creation-service.js";

function harness({
  role = "user",
  verifiedProfile = { status: "verified", mc_nickname: "Player" },
  ownerUser = null,
  telegramResult = { response: { ok: true }, data: { ok: true } },
  user = { id: 42, username: "player" },
  failInsert = false,
} = {}) {
  const calls = [];
  let schemaCalls = 0;
  let achievementCalls = 0;
  const DB = {
    prepare(sql) {
      const query = { sql: String(sql), values: [] };
      calls.push(query);
      const statement = {
        bind(...values) { query.values = values; return statement; },
        async first() {
          if (query.sql.includes("SELECT status,mc_nickname")) return verifiedProfile;
          if (query.sql.includes("SELECT telegram_id, telegram_username")) return ownerUser;
          return null;
        },
        async run() {
          query.ran = true;
          if (failInsert && query.sql.includes("INSERT INTO territories")) throw new Error("D1 insert failed");
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
  const telegramCalls = [];
  const service = createTerritoryCreationService({
    verifyInitData: async (initData, token) => initData === "signed" && token === "bot-token" ? user : null,
    ensureWorldTables: async () => { schemaCalls += 1; },
    getRoleByTelegramId: async () => role,
    parseTwoCoordinates: value => value === "10 -20" ? { x: 10, z: -20 } : null,
    isValidWorldCoordinate: (x, z) => Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= 3008 && Math.abs(z) <= 3008,
    normalizeUsername: value => {
      const clean = String(value || "").trim().replace(/^@+/, "");
      return clean ? `@${clean}` : "";
    },
    json: (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
    telegram: async (...args) => { telegramCalls.push(args); return telegramResult; },
    escapeHtml: value => String(value ?? "").replace(/[&<>]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[char])),
    formatCoordinatePair: (x, z) => `${x} ${z}`,
    evaluateAchievementsForTerritory: async () => { achievementCalls += 1; },
  });
  const request = body => new Request("https://voxygen.test/api/territories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { ...service, DB, calls, telegramCalls, request, get schemaCalls() { return schemaCalls; }, get achievementCalls() { return achievementCalls; } };
}

test("territory creation rejects invalid initData before schema or database work", async () => {
  const h = harness();
  const response = await h.createTerritory(h.request({ initData: "invalid", name: "City", owner: "@owner", coords: "10 -20" }), { BOT_TOKEN: "bot-token", DB: h.DB });
  assert.equal(response.status, 401);
  assert.equal(h.schemaCalls, 0);
  assert.equal(h.calls.length, 0);
});

test("non-inspector territory creation requires a verified Minecraft profile", async () => {
  const h = harness({ verifiedProfile: { status: "pending", mc_nickname: "Player" } });
  const response = await h.createTerritory(h.request({ initData: "signed", name: "City", owner: "@owner", coords: "10 -20" }), { BOT_TOKEN: "bot-token", INSPECTOR_CHAT_ID: "100", DB: h.DB });
  assert.equal(response.status, 403);
  assert.equal(h.schemaCalls, 1);
  assert.equal(h.calls.some(query => query.sql.includes("INSERT INTO territories")), false);
});

test("main inspector creates an approved territory directly without inspector notification", async () => {
  const h = harness({ role: "main_inspector" });
  const response = await h.createTerritory(h.request({ initData: "signed", name: "City", coords: "10 -20" }), { BOT_TOKEN: "bot-token", DB: h.DB });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "approved");
  assert.equal(body.direct, true);
  assert.equal(h.telegramCalls.length, 0);
  const insert = h.calls.find(query => query.sql.includes("INSERT INTO territories"));
  assert.deepEqual(insert.values.slice(1, 4), ["City", "", "X 10 / Z -20"]);
});

test("regular verified user creates a pending request and sends inspector callback actions", async () => {
  const h = harness();
  const response = await h.createTerritory(h.request({ initData: "signed", name: "City", owner: "@owner", coords: "10 -20" }), { BOT_TOKEN: "bot-token", INSPECTOR_CHAT_ID: "100", DB: h.DB });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "pending");
  assert.equal(body.user.id, 42);
  assert.equal(h.telegramCalls.length, 1);
  const payload = h.telegramCalls[0][2];
  assert.equal(payload.chat_id, "100");
  assert.match(payload.reply_markup.inline_keyboard[0][0].callback_data, /^territory_ok:/);
  assert.match(payload.reply_markup.inline_keyboard[0][1].callback_data, /^territory_no:/);
  const insert = h.calls.find(query => query.sql.includes("INSERT INTO territories"));
  assert.equal(insert.values[8], "pending");
});

test("failed inspector notification removes the pending request and returns 502", async () => {
  const h = harness({ telegramResult: { response: { ok: false, status: 500 }, data: { ok: false } } });
  const response = await h.createTerritory(h.request({ initData: "signed", name: "City", owner: "@owner", coords: "10 -20" }), { BOT_TOKEN: "bot-token", INSPECTOR_CHAT_ID: "100", DB: h.DB });
  assert.equal(response.status, 502);
  assert.ok(h.calls.some(query => query.sql.includes("DELETE FROM territories WHERE id=? AND status='pending'") && query.ran));
});

test("invalid fields and missing inspector chat retain their existing error responses", async () => {
  const invalid = harness();
  const invalidResponse = await invalid.createTerritory(invalid.request({ initData: "signed", name: "City", owner: "@owner", coords: "bad" }), { BOT_TOKEN: "bot-token", INSPECTOR_CHAT_ID: "100", DB: invalid.DB });
  assert.equal(invalidResponse.status, 400);
  const missingChat = harness();
  const chatResponse = await missingChat.createTerritory(missingChat.request({ initData: "signed", name: "City", owner: "@owner", coords: "10 -20" }), { BOT_TOKEN: "bot-token", DB: missingChat.DB });
  assert.equal(chatResponse.status, 500);
});
