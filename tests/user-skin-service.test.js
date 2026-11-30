import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidJavaNickname,
  isValidSkinTextureId,
  skinUrlFromTexture,
  syncGeyserSkinForUser,
} from "../bot/src/features/users/skin-service.js";

test("skin service validates Java nicknames and resolved texture identifiers", () => {
  const texture = "a".repeat(32);
  assert.equal(isValidJavaNickname("Counter_Board"), true);
  assert.equal(isValidJavaNickname("nickname with spaces"), false);
  assert.equal(isValidJavaNickname("nickname-that-is-too-long"), false);
  assert.equal(isValidSkinTextureId(texture), true);
  assert.equal(isValidSkinTextureId("not-a-texture"), false);
  assert.equal(skinUrlFromTexture(texture), `https://mc-heads.net/avatar/${texture}/128.png`);
  assert.equal(skinUrlFromTexture(""), null);
});

test("skin service returns a recent cached texture without upstream requests or D1 writes", async () => {
  const texture = "b".repeat(32);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("cached skin must not fetch"); };
  const env = {
    DB: {
      prepare() {
        throw new Error("cached skin must not write");
      },
    },
  };
  try {
    const result = await syncGeyserSkinForUser(env, 42, "BedrockPlayer", "xuid-42", texture, false, Date.now());
    assert.deepEqual(result, {
      xuid: "xuid-42",
      skin_texture_id: texture,
      skin_url: `https://mc-heads.net/avatar/${texture}/128.png`,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("skin service resolves a Geyser texture and persists the same user fields", async () => {
  const texture = "c".repeat(32);
  const requests = [];
  const writes = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    requests.push(String(url));
    if (String(url).includes("/xbox/xuid/")) {
      return { ok: true, json: async () => ({ xuid: "xuid-77" }) };
    }
    if (String(url).includes("/skin/")) {
      return { ok: true, json: async () => ({ texture_id: texture }) };
    }
    throw new Error(`Unexpected upstream request: ${url}`);
  };
  const env = {
    DB: {
      prepare(sql) {
        assert.match(sql, /UPDATE users SET xuid=\?,skin_texture_id=\?,skin_checked_at=\? WHERE telegram_id=\?/);
        return {
          bind(...values) {
            writes.push(values);
            return { async run() { return { success: true }; } };
          },
        };
      },
    },
  };
  try {
    const result = await syncGeyserSkinForUser(env, 77, "BedrockPlayer", null, null, true);
    assert.equal(requests.length, 2);
    assert.match(requests[0], /xbox\/xuid\/BedrockPlayer$/);
    assert.match(requests[1], /\/skin\/xuid-77$/);
    assert.equal(result.xuid, "xuid-77");
    assert.equal(result.skin_texture_id, texture);
    assert.equal(result.skin_url, `https://mc-heads.net/avatar/${texture}/128.png`);
    assert.equal(writes.length, 1);
    assert.equal(writes[0][0], "xuid-77");
    assert.equal(writes[0][1], texture);
    assert.equal(typeof writes[0][2], "number");
    assert.equal(writes[0][3], 77);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
