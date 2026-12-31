import test from "node:test";
import assert from "node:assert/strict";
import { createCustomizationMediaService } from "../bot/src/features/customization/media-service.js";

const pngBytes = Uint8Array.from([
  137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,
  0,0,0,1,0,0,0,1,
]);
const pngDataUrl = `data:image/png;base64,${Buffer.from(pngBytes).toString("base64")}`;

test("visual upload sends the normalized PNG as a Telegram document and returns reusable metadata", async () => {
  let method = "";
  let form = null;
  const service = createCustomizationMediaService({
    telegramMultipart: async (_env, nextMethod, nextForm) => {
      method = nextMethod;
      form = nextForm;
      return {
        response: { ok: true },
        data: { ok: true, result: {
          message_id: 71,
          document: { file_id: "telegram-file", file_unique_id: "telegram-unique", file_size: pngBytes.length },
        } },
      };
    },
  });

  const media = await service.uploadCustomizationItemDocument(
    { SCREENSHOT_STORAGE_CHAT_ID: "-100123" },
    "visual-1",
    pngDataUrl,
  );

  assert.equal(method, "sendDocument");
  assert.equal(form.get("chat_id"), "-100123");
  assert.equal(form.get("document").name, "visual-visual-1.png");
  assert.equal(form.get("document").type, "image/png");
  assert.deepEqual([...new Uint8Array(await form.get("document").arrayBuffer())], [...pngBytes]);
  assert.deepEqual(media, {
    file_id: "telegram-file",
    file_unique_id: "telegram-unique",
    chat_id: "-100123",
    message_id: 71,
    mime_type: "image/png",
    file_name: "visual-visual-1.png",
    file_size: pngBytes.length,
    created_at: media.created_at,
  });
  assert.equal(Number.isFinite(media.created_at), true);
});

test("visual upload rejects malformed data, oversized files and missing storage before Telegram calls", async () => {
  let calls = 0;
  const service = createCustomizationMediaService({
    telegramMultipart: async () => { calls += 1; },
  });
  await assert.rejects(service.uploadCustomizationItemDocument(
    { SCREENSHOT_STORAGE_CHAT_ID: "-100123" }, "visual-1", "data:image/jpeg;base64,AAAA",
  ), { status: 415 });
  await assert.rejects(service.uploadCustomizationItemDocument(
    {}, "visual-1", pngDataUrl,
  ), { status: 503 });
  const large = new Uint8Array(900_001);
  large.set([137,80,78,71,13,10,26,10]);
  const largeUrl = `data:image/png;base64,${Buffer.from(large).toString("base64")}`;
  await assert.rejects(service.uploadCustomizationItemDocument(
    { SCREENSHOT_STORAGE_CHAT_ID: "-100123" }, "visual-1", largeUrl,
  ), { status: 413 });
  assert.equal(calls, 0);
});

test("visual image delivery resolves Telegram file_id privately and streams the original document", async () => {
  const calls = [];
  let ensured = 0;
  const service = createCustomizationMediaService({
    ensureWorldTables: async () => { ensured += 1; },
    telegram: async (_env, method, payload) => {
      calls.push({ method, payload });
      return { response: { ok: true }, data: { ok: true, result: { file_path: "documents/visual.png" } } };
    },
    telegramFile: async (_env, path) => {
      calls.push({ path });
      return new Response(pngBytes, { status: 200 });
    },
    withCors: response => {
      response.headers.set("Access-Control-Allow-Origin", "https://mini-app.test");
      return response;
    },
  });
  const env = { DB: { prepare(sql) {
    assert.match(sql, /FROM customization_item_media/);
    return { bind(id) { assert.equal(id, "visual-1"); return this; }, async first() {
      return { file_id: "telegram-file", mime_type: "image/png", file_size: pngBytes.length };
    } };
  } } };

  const response = await service.serveCustomizationItemImage(
    new Request("https://voxygen.test/api/customization/items/visual-1/image"), env, "visual-1",
  );
  assert.equal(response.status, 200);
  assert.equal(ensured, 1, "the image route must initialize the media table even on a direct first request");
  assert.equal(response.headers.get("Content-Type"), "image/png");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://mini-app.test");
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [...pngBytes]);
  assert.deepEqual(calls, [
    { method: "getFile", payload: { file_id: "telegram-file" } },
    { path: "documents/visual.png" },
  ]);
});

test("missing visual media returns a non-cacheable 404 without Telegram requests", async () => {
  const service = createCustomizationMediaService({
    telegram: async () => { throw new Error("must not call Telegram"); },
    telegramFile: async () => { throw new Error("must not call Telegram"); },
  });
  const env = { DB: { prepare() { return { bind() { return this; }, async first() { return null; } }; } } };
  const response = await service.serveCustomizationItemImage(
    new Request("https://voxygen.test/api/customization/items/missing/image"), env, "missing",
  );
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});
