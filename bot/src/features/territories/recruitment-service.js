export function createTerritoryRecruitmentService({
  requireUser,
  ensureRecruitmentTable,
  isTerritoryManager,
  getTerritoryManagerRows,
  normalizeUsername,
  json,
}) {
  async function hideRecruitmentIfContactLost(env, territoryId, targetId, usernameHint = "") {
    await ensureRecruitmentTable(env);
    const recruitment = await env.DB.prepare(
      `SELECT contact_username,enabled FROM recruitment WHERE territory_id=?`
    ).bind(territoryId).first();
    if (!recruitment || Number(recruitment.enabled || 0) !== 1 || !recruitment.contact_username) return false;

    const target = await env.DB.prepare(
      `SELECT telegram_username FROM users WHERE telegram_id=?`
    ).bind(Number(targetId)).first();
    const contact = normalizeUsername(recruitment.contact_username).toLowerCase();
    const candidates = [target?.telegram_username, usernameHint]
      .map(value => normalizeUsername(value).toLowerCase())
      .filter(Boolean);
    if (!candidates.includes(contact)) return false;

    await env.DB.prepare(
      `UPDATE recruitment SET enabled=0,contact_username=NULL,updated_at=? WHERE territory_id=?`
    ).bind(Date.now(), territoryId).run();
    return true;
  }

  async function saveRecruitment(request, env) {
    const auth = await requireUser(request, env);
    if (auth.error) return auth.error;
    await ensureRecruitmentTable(env);

    let body;
    try { body = await request.json(); }
    catch { return json({ ok: false, error: "Invalid JSON" }, 400); }

    const territoryId = String(body?.territoryId || "").trim();
    const description = String(body?.description || "").trim();
    const enabled = !!body?.enabled;
    if (!territoryId || !description) {
      return json({ ok: false, error: "territoryId and description are required" }, 400);
    }

    const territory = await env.DB.prepare(
      `SELECT id,name FROM territories WHERE id=? AND status='approved'`
    ).bind(territoryId).first();
    if (!territory) return json({ ok: false, error: "City not found" }, 404);
    if (!(await isTerritoryManager(env, territoryId, auth.user.id))) {
      return json({ ok: false, error: "Только основатель/мэр может редактировать объявление" }, 403);
    }

    const requestedUsername = normalizeUsername(body?.recruitmentUsername) || "";
    const managers = await getTerritoryManagerRows(env, territoryId);
    let contactUsername = "";
    if (requestedUsername) {
      const wanted = requestedUsername.replace(/^@/, "").toLowerCase();
      const manager = managers.find(row =>
        String(row.telegram_username || "").replace(/^@/, "").toLowerCase() === wanted
      );
      contactUsername = manager?.telegram_username ? normalizeUsername(manager.telegram_username) : "";
    }
    if (!contactUsername) {
      contactUsername = normalizeUsername(managers.find(row => row.telegram_username)?.telegram_username) || "";
    }

    await env.DB.prepare(`
      INSERT INTO recruitment(territory_id,description,enabled,updated_at,contact_username)
      VALUES(?,?,?,?,?)
      ON CONFLICT(territory_id) DO UPDATE SET
        description=excluded.description,
        enabled=excluded.enabled,
        updated_at=excluded.updated_at,
        contact_username=excluded.contact_username
    `).bind(territoryId, description, enabled ? 1 : 0, Date.now(), contactUsername || null).run();

    return json({ ok: true, recruitmentUsername: contactUsername });
  }

  async function setRecruitmentContact(request, env) {
    const auth = await requireUser(request, env);
    if (auth.error) return auth.error;
    await ensureRecruitmentTable(env);

    let body;
    try { body = await request.json(); }
    catch { return json({ ok: false, error: "Invalid JSON" }, 400); }

    const territoryId = String(body?.territoryId || "").trim();
    const telegramId = Number(body?.telegramId);
    if (!territoryId || !Number.isSafeInteger(telegramId) || telegramId <= 0) {
      return json({ ok: false, error: "territoryId и telegramId обязательны" }, 400);
    }
    if (!(await isTerritoryManager(env, territoryId, auth.user.id))) {
      return json({ ok: false, error: "Недостаточно прав" }, 403);
    }
    if (!(await isTerritoryManager(env, territoryId, telegramId))) {
      return json({ ok: false, error: "Пользователь не является основателем/мэром города" }, 400);
    }

    const user = await env.DB.prepare(
      `SELECT telegram_username FROM users WHERE telegram_id=?`
    ).bind(telegramId).first();
    const username = normalizeUsername(user?.telegram_username) || "";
    if (!username) {
      return json({ ok: false, error: "У этого основателя/мэра нет username в Telegram" }, 400);
    }

    const existing = await env.DB.prepare(
      `SELECT description,enabled FROM recruitment WHERE territory_id=?`
    ).bind(territoryId).first();
    if (!existing) return json({ ok: false, error: "Сначала сохраните объявление о наборе" }, 400);

    await env.DB.prepare(
      `UPDATE recruitment SET contact_username=?,updated_at=? WHERE territory_id=?`
    ).bind(username, Date.now(), territoryId).run();
    return json({ ok: true, recruitmentUsername: username });
  }

  return { hideRecruitmentIfContactLost, saveRecruitment, setRecruitmentContact };
}
