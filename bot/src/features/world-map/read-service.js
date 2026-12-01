/**
 * Read the currently published world-map asset from the URL stored in D1.
 * Upload orchestration remains in Worker.
 */
export function createWorldMapReadService({ ensureMapSettingsTable, json, withCors, fetchImpl = fetch } = {}) {
  const mapSettingsCache = new WeakMap();
  const legacyMapCleanupPromises = new WeakMap();
  const MAP_SETTINGS_CACHE_TTL_MS = 30_000;
  const SUPPORTED_MAP_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

  async function cleanupLegacyMapStorage(env) {
    let promise = legacyMapCleanupPromises.get(env);
    if (!promise) {
      promise = (async () => {
        await ensureMapSettingsTable(env);
        // D1 now stores only the GitHub asset URL/content type. Remove abandoned
        // object-storage pointers and old map payloads that were stored as data URLs.
        await env.DB.prepare(`DELETE FROM app_settings WHERE key IN ('world_map_object_key','vox_map_image','jorick_map_image')`).run();
      })().catch(error => {
        legacyMapCleanupPromises.delete(env);
        throw error;
      });
      legacyMapCleanupPromises.set(env, promise);
    }
    return promise;
  }

  async function getMapSettings(request, env) {
    const startedAt = Date.now();
    try {
      await cleanupLegacyMapStorage(env);
      const now = Date.now();
      let cached = mapSettingsCache.get(env);
      if (!cached || now - cached.fetchedAt >= MAP_SETTINGS_CACHE_TTL_MS) {
        const result = await env.DB.prepare(
          "SELECT key, value FROM app_settings WHERE key IN ('world_map_github_url','world_map_github_content_type')"
        ).all();
        const rows = result?.results || [];
        cached = {
          githubUrl: rows.find(row => row.key === "world_map_github_url")?.value || null,
          contentType: rows.find(row => row.key === "world_map_github_content_type")?.value || null,
          fetchedAt: Date.now(),
        };
        mapSettingsCache.set(env, cached);
      }

      if (!cached.githubUrl) {
        if (request.method === "HEAD") {
          return withCors(new Response(null, { status: 404, headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          }}));
        }
        return json({ ok: false, code: "MAP_NOT_UPLOADED", error: "Карта ещё не загружена. Главный инспектор может загрузить её в профиле." }, 404);
      }

      let upstream = await fetchImpl(cached.githubUrl, { method: request.method, redirect: "follow" });
      if (!upstream.ok) {
        // Another Worker isolate may still have the previous URL cached while a
        // new image is being published. Refresh D1 once before returning an error.
        const latestResult = await env.DB.prepare(
          "SELECT key, value FROM app_settings WHERE key IN ('world_map_github_url','world_map_github_content_type')"
        ).all();
        const latestRows = latestResult?.results || [];
        const latestUrl = latestRows.find(row => row.key === "world_map_github_url")?.value || null;
        if (latestUrl && latestUrl !== cached.githubUrl) {
          cached = {
            githubUrl: latestUrl,
            contentType: latestRows.find(row => row.key === "world_map_github_content_type")?.value || null,
            fetchedAt: Date.now(),
          };
          mapSettingsCache.set(env, cached);
          upstream = await fetchImpl(cached.githubUrl, { method: request.method, redirect: "follow" });
        }
        if (!upstream.ok) {
          console.error(JSON.stringify({ event: "github_map_fetch_failed", status: upstream.status }));
          return json({ ok: false, error: "Не удалось получить карту из GitHub Releases." }, 502);
        }
      }

      const storedType = String(cached.contentType || "").split(";")[0].trim().toLowerCase();
      const urlPath = new URL(cached.githubUrl).pathname.toLowerCase();
      const inferredType = urlPath.endsWith(".jpg") || urlPath.endsWith(".jpeg") ? "image/jpeg"
        : urlPath.endsWith(".webp") ? "image/webp" : "image/png";
      const contentType = SUPPORTED_MAP_TYPES.has(storedType) ? storedType : inferredType;
      // Each upload receives a unique GitHub asset filename. Expose that filename
      // as a cache key so clients can cache this large, immutable image for a year
      // without keeping an obsolete map after the next upload.
      let mapVersion = "map";
      try {
        const assetName = new URL(cached.githubUrl).pathname.split("/").pop() || "";
        mapVersion = decodeURIComponent(assetName).replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 120) || "map";
      } catch {}
      const requestedVersion = new URL(request.url).searchParams.get("v");
      const cacheControl = requestedVersion === mapVersion
        ? "public, max-age=31536000, immutable"
        : "public, max-age=300";
      const headers = new Headers({
        "Content-Type": contentType,
        "Cache-Control": cacheControl,
        "X-Map-Version": mapVersion,
        "X-Content-Type-Options": "nosniff",
      });
      const length = upstream.headers.get("Content-Length");
      if (length) headers.set("Content-Length", length);
      const etag = upstream.headers.get("ETag");
      if (etag) headers.set("ETag", etag);
      const response = withCors(new Response(request.method === "HEAD" ? null : upstream.body, { status: 200, headers }));
      response.headers.set("Server-Timing", `map-settings;dur=${Math.max(0, Date.now() - startedAt)}`);
      return response;
    } catch (error) {
      console.error("GET world map error:", String(error?.message || error));
      const response = json({ ok: false, error: "Не удалось загрузить карту мира" }, 500);
      response.headers.set("Server-Timing", `map-settings;dur=${Math.max(0, Date.now() - startedAt)}`);
      return response;
    }
  }

  function invalidateMapSettingsCache(env) {
    mapSettingsCache.delete(env);
  }

  return { cleanupLegacyMapStorage, getMapSettings, invalidateMapSettingsCache };
}
