export function createTerritoryRecruitmentService({
  requireUser,
  ensureRecruitmentTable,
  isTerritoryManager,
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

    const updated = await env.DB.prepare(
      `UPDATE recruitment SET enabled=0,contact_username=NULL,updated_at=?
       WHERE territory_id=? AND enabled=1
         AND lower(replace(trim(COALESCE(contact_username,'')),'@',''))=lower(replace(trim(?),'@',''))`
    ).bind(Date.now(), territoryId, contact).run();
    return Number(updated.meta?.changes || 0) > 0;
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

    // Resolve the contact from the same eligibility rules enforced again by the
    // atomic INSERT below. A manager with a username but an unverified/missing
    // Minecraft profile must not cause the entire recruitment save to fail.
    const eligibleContactsResult = await env.DB.prepare(`
      SELECT contact.telegram_id,contact.telegram_username
      FROM territories t
      JOIN users contact ON (
        contact.telegram_id=t.owner_telegram_id OR EXISTS (
          SELECT 1 FROM territory_managers tm
          WHERE tm.territory_id=t.id AND tm.telegram_id=contact.telegram_id
        )
      )
      WHERE t.id=? AND t.status='approved'
        AND contact.status='verified'
        AND trim(COALESCE(contact.mc_nickname,''))<>''
        AND trim(COALESCE(contact.telegram_username,''))<>''
        AND NOT EXISTS(
          SELECT 1 FROM account_deletion_locks
          WHERE telegram_id=contact.telegram_id
        )
      ORDER BY
        CASE WHEN contact.telegram_id=t.owner_telegram_id THEN 0 ELSE 1 END,
        (SELECT MIN(tm.granted_at) FROM territory_managers tm
         WHERE tm.territory_id=t.id AND tm.telegram_id=contact.telegram_id) ASC,
        contact.telegram_id ASC
    `).bind(territoryId).all();
    const eligibleContacts = eligibleContactsResult.results || [];
    const usernameKey = value => normalizeUsername(value).replace(/^@+/, "").toLowerCase();
    const wanted = usernameKey(body?.recruitmentUsername);
    const requestedContact = wanted
      ? eligibleContacts.find(row => usernameKey(row.telegram_username) === wanted)
      : null;
    const contactUsername = normalizeUsername(
      (requestedContact || eligibleContacts[0])?.telegram_username
    ) || "";

    const saved=await env.DB.prepare(`
      INSERT INTO recruitment(territory_id,description,enabled,updated_at,contact_username)
      SELECT ?,?,?,?,? WHERE EXISTS (
        SELECT 1 FROM territories t
        WHERE t.id=? AND t.status='approved'
          AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
          AND (t.owner_telegram_id=? OR EXISTS (
            SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=?
          ))
      ) AND (? IS NULL OR EXISTS (
        SELECT 1 FROM territories contact_territory
        JOIN users contact ON lower(replace(trim(contact.telegram_username),'@',''))=lower(replace(trim(?),'@',''))
          AND contact.status='verified'
          AND trim(COALESCE(contact.mc_nickname,''))<>''
          AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=contact.telegram_id)
        WHERE contact_territory.id=? AND contact_territory.status='approved'
          AND (contact_territory.owner_telegram_id=contact.telegram_id OR EXISTS (
            SELECT 1 FROM territory_managers contact_manager
            WHERE contact_manager.territory_id=contact_territory.id
              AND contact_manager.telegram_id=contact.telegram_id
          ))
      ))
      ON CONFLICT(territory_id) DO UPDATE SET
        description=excluded.description,
        enabled=excluded.enabled,
        updated_at=excluded.updated_at,
        contact_username=excluded.contact_username
    `).bind(territoryId, description, enabled ? 1 : 0, Date.now(), contactUsername || null, territoryId, Number(auth.user.id), Number(auth.user.id), Number(auth.user.id), contactUsername || null, contactUsername, territoryId).run();
    if(!saved.meta?.changes)return json({ok:false,error:'Права управления изменились. Обновите страницу.'},403);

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

    const updated=await env.DB.prepare(`UPDATE recruitment
      SET contact_username=(SELECT telegram_username FROM users WHERE telegram_id=? AND status='verified'),updated_at=?
      WHERE territory_id=?
        AND EXISTS (SELECT 1 FROM territories t
          WHERE t.id=recruitment.territory_id AND t.status='approved'
            AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
            AND (t.owner_telegram_id=? OR EXISTS (
              SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=?
            )))
        AND EXISTS (SELECT 1 FROM territories t JOIN users contact ON contact.telegram_id=? AND contact.status='verified'
          AND trim(COALESCE(contact.mc_nickname,''))<>'' AND trim(COALESCE(contact.telegram_username,''))<>''
          AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=contact.telegram_id)
          WHERE t.id=recruitment.territory_id AND t.status='approved'
            AND (t.owner_telegram_id=contact.telegram_id OR EXISTS (
              SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=contact.telegram_id
            )))
    `).bind(telegramId,Date.now(),territoryId,Number(auth.user.id),Number(auth.user.id),Number(auth.user.id),telegramId).run();
    if(!updated.meta?.changes)return json({ok:false,error:'Состав управляющих изменился. Обновите данные и повторите действие.'},409);
    return json({ ok: true, recruitmentUsername: username });
  }

  return { hideRecruitmentIfContactLost, saveRecruitment, setRecruitmentContact };
}
