import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidJavaNickname,
  isValidSkinTextureId,
  lookupJavaSkinTexture,
  skinUrlFromTexture,
  syncGeyserSkinForUser,
} from "../bot/src/features/users/skin-service.js";

const originalFetch = globalThis.fetch;
const texture = "a".repeat(32);
const uuid = "1234567890abcdef1234567890abcdef";
const encodedTextures = btoa(JSON.stringify({
  textures: { SKIN: { url: `https://textures.minecraft.net/texture/${texture}` } },
}));

test("skin service validates Java nicknames and resolved texture identifiers", () => {
  assert.equal(isValidJavaNickname("Counter_Board"), true);
  assert.equal(isValidJavaNickname("nickname with spaces"), false);
  assert.equal(isValidJavaNickname("nickname-that-is-too-long"), false);
  assert.equal(isValidSkinTextureId(texture), true);
  assert.equal(isValidSkinTextureId("not-a-texture"), false);
  assert.equal(skinUrlFromTexture(texture), `https://mc-heads.net/avatar/${texture}/128.png`);
  assert.equal(skinUrlFromTexture(""), null);
});

test("Java lookup falls through a failed name endpoint and resolves the session skin", async () => {
  const requests = [];
  globalThis.fetch = async url => {
    requests.push(String(url));
    if (String(url).includes("api.minecraftservices.com")) return { ok:false, status:404 };
    if (String(url).includes("api.mojang.com/minecraft/profile/lookup/name/")) {
      return { ok:true, status:200, json:async()=>({ id:uuid, name:"Scul_k" }) };
    }
    if (String(url).includes("sessionserver.mojang.com")) {
      return { ok:true, status:200, json:async()=>({ properties:[{ name:"textures", value:encodedTextures }] }) };
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    assert.equal(await lookupJavaSkinTexture("Scul_k"), texture);
    assert.equal(requests.length, 3);
    assert.match(requests[0], /api\.minecraftservices\.com/);
    assert.match(requests[1], /api\.mojang\.com\/minecraft\/profile\/lookup\/name/);
    assert.match(requests[2], new RegExp(`sessionserver\\.mojang\\.com.*${uuid}`));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Java lookup reports no profile when every public name endpoint rejects the nickname", async () => {
  let sessionRequested = false;
  globalThis.fetch = async url => {
    if (String(url).includes("sessionserver")) sessionRequested = true;
    return { ok:false, status:404 };
  };
  try {
    assert.equal(await lookupJavaSkinTexture("Scul_k"), null);
    assert.equal(sessionRequested, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Java lookup resolves skin directly from PlayerDB after official endpoints are unavailable", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    const target = String(url);
    requests.push({ target, options });
    if (target.includes("api.minecraftservices.com") || target.includes("api.mojang.com")) {
      return { ok:false, status:403 };
    }
    if (target.includes("playerdb.co")) {
      return {
        ok:true,
        status:200,
        json:async()=>({
          code:"player.found",
          success:true,
          data:{ player:{ username:"Scul_k", skin_texture:`https://textures.minecraft.net/texture/${texture}` } },
        }),
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    assert.equal(await lookupJavaSkinTexture("Scul_k"), texture);
    assert.equal(requests.length, 4);
    assert.match(requests[3].target, /playerdb\.co\/api\/player\/minecraft\/Scul_k$/);
    assert.equal(requests[3].options.headers["User-Agent"], "Voxygen Minecraft skin lookup");
    const sharedSignal = requests[0].options.signal;
    assert.ok(sharedSignal instanceof AbortSignal);
    assert.ok(requests.every(request => request.options.signal === sharedSignal));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Java lookup uses Ashcon only after PlayerDB is unavailable", async () => {
  const requests = [];
  globalThis.fetch = async url => {
    const target = String(url);
    requests.push(target);
    if (target.includes("api.minecraftservices.com") || target.includes("api.mojang.com")) {
      return { ok:false, status:403 };
    }
    if (target.includes("playerdb.co")) return { ok:false, status:503 };
    if (target.includes("api.ashcon.app")) {
      return {
        ok:true,
        status:200,
        json:async()=>({ uuid, username:"Scul_k", textures:{ skin:{ url:`https://textures.minecraft.net/texture/${texture}` } } }),
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    assert.equal(await lookupJavaSkinTexture("Scul_k"), texture);
    assert.equal(requests.length, 5);
    assert.match(requests[3], /playerdb\.co/);
    assert.match(requests[4], /api\.ashcon\.app\/mojang\/v2\/user\/Scul_k$/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Java lookup resolves a current skin from MCProfiles after earlier providers fail", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    const target = String(url);
    requests.push({ target, options });
    if (target.includes("api.minecraftservices.com") || target.includes("api.mojang.com")) return { ok:false, status:403 };
    if (target.includes("playerdb.co")) return { ok:false, status:500 };
    if (target.includes("api.ashcon.app")) return { ok:false, status:429 };
    if (target.includes("mcprofiles.me/api/player/")) {
      return {
        ok:true,
        status:200,
        json:async()=>({
          kind:"profile",
          data:{
            username:"Scul_k",
            textures:{ skinUrl:`https://textures.minecraft.net/texture/${texture}` },
            texturesFrom:{ authoritative:true },
          },
        }),
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    assert.equal(await lookupJavaSkinTexture("Scul_k"), texture);
    assert.equal(requests.length, 6);
    assert.match(requests[5].target, /mcprofiles\.me\/api\/player\/Scul_k$/);
    assert.equal(requests[5].options.headers["User-Agent"], "Voxygen Minecraft skin lookup");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Java lookup accepts a matching MCProfiles archive fallback when it contains a valid skin", async () => {
  const originalInfo = console.info;
  const events = [];
  globalThis.fetch = async url => {
    const target = String(url);
    if (target.includes("api.minecraftservices.com") || target.includes("api.mojang.com")) return { ok:false, status:403 };
    if (target.includes("playerdb.co") || target.includes("api.ashcon.app")) return { ok:false, status:503 };
    if (target.includes("mcprofiles.me")) {
      return {
        ok:true,
        status:200,
        json:async()=>({
          kind:"archiveFallback",
          data:{
            username:"scul_k",
            textureHash:texture,
            texturesFrom:{ authoritative:false },
          },
        }),
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  console.info = message => events.push(JSON.parse(message));
  try {
    assert.equal(await lookupJavaSkinTexture("Scul_k"), texture);
    assert.ok(events.some(event => event.event === "java_skin_mcprofiles_lookup_success" && event.kind === "archiveFallback" && event.authoritative === false));
  } finally {
    globalThis.fetch = originalFetch;
    console.info = originalInfo;
  }
});

test("Java lookup rejects historical or mismatched MCProfiles results", async () => {
  for (const payload of [
    { kind:"historicalMatches", data:{ username:"Scul_k", textureHash:texture } },
    { kind:"profile", data:{ username:"DifferentPlayer", textureHash:texture } },
  ]) {
    globalThis.fetch = async url => {
      const target = String(url);
      if (target.includes("api.minecraftservices.com") || target.includes("api.mojang.com")) return { ok:false, status:403 };
      if (target.includes("playerdb.co") || target.includes("api.ashcon.app")) return { ok:false, status:503 };
      if (target.includes("mcprofiles.me")) return { ok:true, status:200, json:async()=>payload };
      throw new Error(`Unexpected request: ${url}`);
    };
    try {
      assert.equal(await lookupJavaSkinTexture("Scul_k"), null);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
});

test("Java lookup skips PlayerDB and Ashcon after official 404s but still checks MCProfiles", async () => {
  const requests = [];
  globalThis.fetch = async url => {
    const target=String(url);
    requests.push(target);
    if(target.includes("mcprofiles.me")) {
      return { ok:true, status:200, json:async()=>({ kind:"notFound" }) };
    }
    return { ok:false, status:404 };
  };
  try {
    assert.equal(await lookupJavaSkinTexture("Scul_k"), null);
    assert.equal(requests.length, 4);
    assert.ok(requests.slice(0,3).every(url=>!url.includes("playerdb")&&!url.includes("ashcon")&&!url.includes("mcprofiles")));
    assert.ok(requests[3].includes("mcprofiles.me/api/player/Scul_k"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Java lookup accepts a matching MCProfiles archive fallback after official 404s", async () => {
  const requests = [];
  globalThis.fetch = async url => {
    const target=String(url);
    requests.push(target);
    if(target.includes("mcprofiles.me")) {
      return {
        ok:true,
        status:200,
        json:async()=>({
          kind:"archiveFallback",
          data:{
            username:"5opka",
            textureHash:texture,
            texturesFrom:{ authoritative:false },
          },
        }),
      };
    }
    return { ok:false, status:404 };
  };
  try {
    assert.equal(await lookupJavaSkinTexture("5opka"), texture);
    assert.equal(requests.length, 4);
    assert.ok(requests[3].includes("mcprofiles.me/api/player/5opka"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Java lookup rejects an Ashcon response without a valid skin texture", async () => {
  globalThis.fetch = async url => {
    if (String(url).includes("api.ashcon.app")) {
      return { ok:true, status:200, json:async()=>({ uuid, username:"Scul_k", textures:{ skin:null } }) };
    }
    return { ok:false, status:403 };
  };
  try {
    assert.equal(await lookupJavaSkinTexture("Scul_k"), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Java lookup returns null when the session profile has no textures property", async () => {
  globalThis.fetch = async url => {
    if (String(url).includes("api.minecraftservices.com")) {
      return { ok:true, status:200, json:async()=>({ id:uuid }) };
    }
    return { ok:true, status:200, json:async()=>({ properties:[] }) };
  };
  try {
    assert.equal(await lookupJavaSkinTexture("Scul_k"), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Java lookup returns null for a malformed texture property", async () => {
  globalThis.fetch = async url => {
    if (String(url).includes("api.minecraftservices.com")) {
      return { ok:true, status:200, json:async()=>({ id:uuid }) };
    }
    return { ok:true, status:200, json:async()=>({ properties:[{ name:"textures", value:"not-valid-base64-json" }] }) };
  };
  try {
    assert.equal(await lookupJavaSkinTexture("Scul_k"), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("skin service returns a recent cached texture without upstream requests or D1 writes", async () => {
  const cachedTexture = "b".repeat(32);
  globalThis.fetch = async () => { throw new Error("cached skin must not fetch"); };
  const env = {
    DB: {
      prepare() {
        throw new Error("cached skin must not write");
      },
    },
  };
  try {
    const result = await syncGeyserSkinForUser(env, 42, "BedrockPlayer", "xuid-42", cachedTexture, false, Date.now());
    assert.deepEqual(result, {
      xuid: "xuid-42",
      skin_texture_id: cachedTexture,
      skin_url: `https://mc-heads.net/avatar/${cachedTexture}/128.png`,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("skin service resolves a Geyser texture and persists the same user fields", async () => {
  const geyserTexture = "c".repeat(32);
  const requests = [];
  const writes = [];
  globalThis.fetch = async url => {
    requests.push(String(url));
    if (String(url).includes("/xbox/xuid/")) {
      return { ok: true, json: async () => ({ xuid: "xuid-77" }) };
    }
    if (String(url).includes("/skin/")) {
      return { ok: true, json: async () => ({ texture_id: geyserTexture }) };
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
            return {
              async run() {
                return { success: true };
              },
            };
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
    assert.equal(result.skin_texture_id, geyserTexture);
    assert.equal(result.skin_url, `https://mc-heads.net/avatar/${geyserTexture}/128.png`);
    assert.equal(writes.length, 1);
    assert.equal(writes[0][0], "xuid-77");
    assert.equal(writes[0][1], geyserTexture);
    assert.equal(typeof writes[0][2], "number");
    assert.equal(writes[0][3], 77);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("skin service falls back from an unavailable Geyser lookup to Java and persists the texture", async () => {
  const writes = [];
  globalThis.fetch = async url => {
    const target = String(url);
    if (target.includes("api.geysermc.org")) return { ok:false, status:404 };
    if (target.includes("api.minecraftservices.com")) {
      return { ok:true, status:200, json:async()=>({ id:uuid, name:"Scul_k" }) };
    }
    if (target.includes("sessionserver.mojang.com")) {
      return { ok:true, status:200, json:async()=>({ properties:[{ name:"textures", value:encodedTextures }] }) };
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  const env = {
    DB: {
      prepare(sql) {
        assert.match(sql, /UPDATE users SET xuid=\?,skin_texture_id=\?,skin_checked_at=\? WHERE telegram_id=\?/);
        return {
          bind(...values) {
            writes.push(values);
            return { async run() { return { success:true }; } };
          },
        };
      },
    },
  };
  try {
    const result = await syncGeyserSkinForUser(env, 88, "Scul_k", null, null, true);
    assert.equal(result.xuid, null);
    assert.equal(result.skin_texture_id, texture);
    assert.equal(result.skin_url, `https://mc-heads.net/avatar/${texture}/128.png`);
    assert.equal(writes.length, 1);
    assert.equal(writes[0][0], null);
    assert.equal(writes[0][1], texture);
    assert.equal(writes[0][3], 88);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("skin service diagnoses a successful Geyser response without an XUID before Java fallback", async () => {
  const events = [];
  const originalWarn = console.warn;
  const originalInfo = console.info;
  const writes = [];
  globalThis.fetch = async url => {
    const target = String(url);
    if (target.includes("/xbox/xuid/")) {
      return { ok:true, status:200, json:async()=>({}) };
    }
    if (target.includes("api.minecraftservices.com") || target.includes("api.mojang.com")) {
      return { ok:false, status:403 };
    }
    if (target.includes("playerdb.co") || target.includes("api.ashcon.app") || target.includes("mcprofiles.me")) return { ok:false, status:503 };
    throw new Error(`Unexpected request: ${url}`);
  };
  console.warn = message => events.push(JSON.parse(message));
  console.info = message => events.push(JSON.parse(message));
  const env = {
    DB: {
      prepare() {
        return {
          bind(...values) {
            writes.push(values);
            return { async run() { return { success:true }; } };
          },
        };
      },
    },
  };
  try {
    const result = await syncGeyserSkinForUser(env, 99, "Scul_k", null, null, true);
    assert.equal(result.xuid, null);
    assert.equal(result.skin_texture_id, null);
    assert.equal(result.skin_url, null);
    assert.equal(writes.length, 1);
    assert.equal(writes[0][0], null);
    assert.equal(writes[0][1], null);
    assert.ok(events.some(event => event.event === "geyser_skin_lookup_response" && event.stage === "xuid" && event.status === 200 && event.has_xuid === false));
    assert.ok(events.some(event => event.event === "geyser_xuid_lookup_missing_xuid"));
    assert.ok(events.some(event => event.event === "java_skin_playerdb_lookup_failed" && event.status === 503));
    assert.ok(events.some(event => event.event === "java_skin_ashcon_lookup_failed" && event.status === 503));
    assert.ok(events.some(event => event.event === "java_skin_mcprofiles_lookup_failed" && event.status === 503));
    assert.ok(events.some(event => event.event === "java_skin_name_lookup_exhausted" && event.playerdb_attempted === true && event.ashcon_attempted === true && event.mcprofiles_attempted === true));
  } finally {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
    console.info = originalInfo;
  }
});
