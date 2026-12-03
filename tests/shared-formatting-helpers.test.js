import test from "node:test";
import assert from "node:assert/strict";
import { normalizeUsername, normalizeMcNickname } from "../bot/src/shared/identity.js";
import { normalizeTimezoneOffset } from "../shared/timezone.js";
import { stripMinecraftFormatting } from "../shared/minecraft-formatting.js";
import { formatTerritoryCoords, formatCoordinatePair } from "../bot/src/features/territories/formatting.js";
import { normalizeUserTimezone, formatEventTimeForUser } from "../bot/src/features/events/time-formatting.js";
import { normalizeVisualCommandText } from "../bot/src/telegram/formatting.js";

test("Telegram usernames and Minecraft nicknames retain their distinct normalization rules", () => {
  assert.equal(normalizeUsername(" @@VoxUser "), "@VoxUser");
  assert.equal(normalizeUsername("   "), "");
  assert.equal(normalizeMcNickname(" @@VoxUser "), "VoxUser");
});

test("territory coordinate formatting preserves parsed and fallback values", () => {
  assert.equal(formatTerritoryCoords("X: 12 Z: -34"), "12 / -34");
  assert.equal(formatTerritoryCoords("  custom location  "), "custom location");
  assert.equal(formatTerritoryCoords("  "), "Координаты не указаны");
  assert.equal(formatCoordinatePair(12.12345678, -34), "12.123457 -34");
});

test("event timezone normalization retains supported quarter-hour offsets and UTC+3 fallback", () => {
  assert.equal(normalizeUserTimezone("UTC+5:30"), "UTC+5:30");
  assert.equal(normalizeUserTimezone("UTC+5:30"), normalizeTimezoneOffset("UTC+5:30"));
  assert.equal(normalizeUserTimezone("-12"), "UTC-12");
  assert.equal(normalizeUserTimezone("UTC+15"), "UTC+3");
  assert.equal(normalizeUserTimezone("UTC-12:15"), "UTC+3");
  assert.match(formatEventTimeForUser(0, "UTC+3"), /03:00/);
});

test("visual command normalization strips Minecraft and rich-text formatting", () => {
  assert.equal(normalizeVisualCommandText("§aHELLO\u00a0**World**"), "hello world");
  assert.equal(stripMinecraftFormatting("§x§1§2§3§4§5§6§lTest"), "Test");
});
