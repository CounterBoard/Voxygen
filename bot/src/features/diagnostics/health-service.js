export function createHealthService({ telegram, json }) {
  async function health(env, request) {
    const result = {
      ok: false,
      worker: { status: "ok" },
      telegram: { status: "not_checked", tokenConfigured: Boolean(String(env.BOT_TOKEN || "").trim()) },
      database: { status: "not_checked" },
    };

    try {
      if (!env.DB) throw new Error("D1 binding missing");
      await env.DB.prepare("SELECT 1 AS ok").first();
      await env.DB.prepare("SELECT COUNT(*) AS count FROM territories").first();
      await env.DB.prepare("SELECT COUNT(*) AS count FROM users").first();
      result.database = { status: "ok", readOnlyChecks: 3 };
    } catch (error) {
      result.database = { status: "error" };
      console.error(JSON.stringify({ event: "health_check_failed", component: "database", code: "D1_READ_FAILED" }));
    }

    const token = String(env.BOT_TOKEN || "").trim();
    if (!token) {
      result.telegram = { status: "not_configured", tokenConfigured: false };
    } else {
      try {
        const { response, data } = await telegram(env, "getMe", {});
        result.telegram = {
          status: response.ok && data?.ok ? "ok" : "error",
          tokenConfigured: true,
        };
      } catch (error) {
        result.telegram = { status: "error", tokenConfigured: true };
      }
    }

    result.ok = result.worker.status === "ok"
      && result.database.status === "ok"
      && result.telegram.status === "ok";
    return json(result, result.ok ? 200 : 503);
  }

  return { health };
}
