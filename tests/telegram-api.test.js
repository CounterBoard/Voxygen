import test from "node:test";
import assert from "node:assert/strict";
import { TELEGRAM_API, telegram, telegramMultipart, telegramFile } from "../bot/src/telegram/api.js";

test("Telegram API module exposes the shared Bot API base URL", () => {
  assert.equal(TELEGRAM_API, "https://api.telegram.org");
});

test("telegram API rejects a missing bot token before making a request", async () => {
  await assert.rejects(
    telegram({}, "sendMessage", { chat_id: 1, text: "hello" }),
    /BOT_TOKEN is not configured/,
  );
});

test("telegram API trims the configured token and preserves the HTTP request contract", async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl = "";
  let requestOptions = null;
  globalThis.fetch = async (url, options) => {
    requestUrl = String(url);
    requestOptions = options;
    return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const payload = { chat_id: 123, text: "Voxygen", parse_mode: "HTML" };
  try {
    const result = await telegram({ BOT_TOKEN: "  test-token  " }, "sendMessage", payload);
    assert.equal(requestUrl, "https://api.telegram.org/bottest-token/sendMessage");
    assert.equal(requestOptions.method, "POST");
    assert.deepEqual(requestOptions.headers, { "Content-Type": "application/json" });
    assert.deepEqual(JSON.parse(requestOptions.body), payload);
    assert.ok(requestOptions.signal instanceof AbortSignal);
    assert.equal(result.response.status, 200);
    assert.deepEqual(result.data, { ok: true, result: { message_id: 42 } });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

 
test("Telegram multipart helper preserves FormData and lets fetch set the boundary", async () => {
  const originalFetch = globalThis.fetch;
  const form = new FormData();
  form.append("chat_id", "123");
  form.append("caption", "Screenshot");
  let requestUrl = "";
  let requestOptions = null;
  globalThis.fetch = async (url, options) => {
    requestUrl = String(url);
    requestOptions = options;
    return new Response(JSON.stringify({ ok: true, result: { message_id: 43 } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const result = await telegramMultipart({ BOT_TOKEN: " test-token " }, "sendPhoto", form);
    assert.equal(requestUrl, "https://api.telegram.org/bottest-token/sendPhoto");
    assert.equal(requestOptions.method, "POST");
    assert.equal(requestOptions.body, form);
    assert.ok(requestOptions.signal instanceof AbortSignal);
    assert.equal(requestOptions.headers, undefined);
    assert.equal(result.data.result.message_id, 43);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Telegram file helper centralizes token URLs and rejects unsafe paths", async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl = "";
  let requestOptions = null;
  globalThis.fetch = async (url, options) => {
    requestUrl = String(url);
    requestOptions = options;
    return new Response("file-bytes", { status: 200 });
  };
  try {
    const response = await telegramFile({ BOT_TOKEN: " test-token " }, "photos/screenshot file.jpg");
    assert.equal(requestUrl, "https://api.telegram.org/file/bottest-token/photos/screenshot%20file.jpg");
    assert.ok(requestOptions.signal instanceof AbortSignal);
    assert.equal(await response.text(), "file-bytes");
    await assert.rejects(telegramFile({ BOT_TOKEN: "test-token" }, "../secret"), /Invalid Telegram file path/);
    await assert.rejects(telegramFile({ BOT_TOKEN: "test-token" }, "photos/../secret"), /Invalid Telegram file path/);
    await assert.rejects(telegramFile({ BOT_TOKEN: "test-token" }, "photos/file.jpg?x=1"), /Invalid Telegram file path/);
    await assert.rejects(telegramFile({}, "photos/file.jpg"), /BOT_TOKEN is not configured/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Telegram multipart helper rejects a missing token and non-FormData payload", async () => {
  await assert.rejects(telegramMultipart({}, "sendPhoto", new FormData()), /BOT_TOKEN is not configured/);
  await assert.rejects(telegramMultipart({ BOT_TOKEN: "test-token" }, "sendPhoto", {}), /must be FormData/);
});
