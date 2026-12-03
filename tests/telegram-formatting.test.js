import test from "node:test";
import assert from "node:assert/strict";
import { escapeTelegramHtml, formatTelegramNickname, stripMinecraftFormatting } from "../bot/src/telegram/formatting.js";

test("Telegram nicknames are rendered as escaped inline code for copyable text", () => {
  assert.equal(formatTelegramNickname("CounterBoard"), "<code>CounterBoard</code>");
  assert.equal(formatTelegramNickname("<Admin>"), "<code>&lt;Admin&gt;</code>");
  assert.equal(formatTelegramNickname("  "), "<code>Ник не указан</code>");
});

test("Telegram text strips legacy and hex Minecraft formatting before HTML escaping", () => {
  assert.equal(formatTelegramNickname("§4§lTest"), "<code>Test</code>");
  assert.equal(formatTelegramNickname("§x§1§2§3§4§5§6§lTest"), "<code>Test</code>");
  assert.equal(formatTelegramNickname("<§cAdmin>"), "<code>&lt;Admin&gt;</code>");
});

test("Telegram HTML escaping removes Minecraft color/style codes before escaping", () => {
  assert.equal(escapeTelegramHtml("§4§lTest"), "Test");
  assert.equal(escapeTelegramHtml("§x§1§2§3§4§5§6§l<Admin>"), "&lt;Admin&gt;");
  assert.equal(stripMinecraftFormatting("§4§lTest"), "Test");
});
