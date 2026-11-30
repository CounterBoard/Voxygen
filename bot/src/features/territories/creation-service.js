/**
 * Territory creation request lifecycle.
 *
 * The Worker retains HTTP route dispatch. Authentication, role lookup,
 * validation, Telegram delivery and achievement evaluation are injected so
 * this service preserves the existing runtime contract and remains testable.
 */
export function createTerritoryCreationService({
  verifyInitData,
  ensureWorldTables,
  getRoleByTelegramId,
  parseTwoCoordinates,
  isValidWorldCoordinate,
  normalizeUsername,
  json,
  telegram,
  escapeHtml,
  formatCoordinatePair,
  evaluateAchievementsForTerritory,
} = {}) {
  async function createTerritory(request, env) {
    let body;
    try { body = await request.json(); }
    catch { return json({ ok: false, error: "Invalid JSON" }, 400); }

    const initData = String(body?.initData || request.headers.get("X-Telegram-Init-Data") || "").trim();
    const user = await verifyInitData(initData, String(env.BOT_TOKEN || "").trim());
    if (!user) return json({ ok: false, error: "Unauthorized" }, 401);
    await ensureWorldTables(env);
    const role = await getRoleByTelegramId(env, user.id, user.username || "");
    const isMainInspector = role === 'main_inspector';
    if (!isMainInspector) {
      const verifiedProfile = await env.DB.prepare(`SELECT status,mc_nickname FROM users WHERE telegram_id=? LIMIT 1`).bind(Number(user.id)).first();
      if (verifiedProfile?.status !== 'verified' || !String(verifiedProfile?.mc_nickname || '').trim()) {
        return json({ ok: false, error: 'Для добавления города нужен подтверждённый никнейм Minecraft' }, 403);
      }
    }

    const name = String(body?.name || "").trim();
    const owner = String(body?.owner || "").trim();
    const coords = String(body?.coords || "").trim();
    const parsed = parseTwoCoordinates(coords);
    if (!name || (!isMainInspector && !owner) || !parsed || !isValidWorldCoordinate(parsed.x, parsed.z)) {
      const requirement = isMainInspector ? "Укажите название и две координаты от −3008 до 3007" : "Укажите название, владельца и две координаты от −3008 до 3007";
      return json({ ok: false, error: requirement }, 400);
    }
    if (name.length > 120 || owner.length > 120) return json({ ok: false, error: "Название или имя владельца слишком длинное" }, 400);

    const id = crypto.randomUUID();
    const username = String(user.username || "").trim();
    const createdAt = Date.now();
    const ownerUsername = normalizeUsername(owner).replace(/^@/, '');
    let ownerUser = null;
    if (ownerUsername) {
      ownerUser = await env.DB.prepare(`SELECT telegram_id, telegram_username FROM users WHERE lower(replace(telegram_username, '@', '')) = lower(?) AND status='verified' LIMIT 1`).bind(ownerUsername).first();
    }
    const palette = ["#A855F7", "#22C55E", "#38BDF8", "#F59E0B", "#EF4444", "#EC4899", "#14B8A6", "#8B5CF6", "#F97316"];
    const accent = palette[Math.floor(Math.random() * palette.length)];
    const status = isMainInspector ? 'approved' : 'pending';
    const inspectorChatId = String(env.INSPECTOR_CHAT_ID || "").trim();
    if (!isMainInspector && !inspectorChatId) {
      return json({ ok: false, error: "INSPECTOR_CHAT_ID is not configured" }, 500);
    }

    try {
      await env.DB.prepare(`
        INSERT INTO territories
        (id, name, owner_input, coords, requested_by_id, requested_by_username,
         owner_telegram_id, owner_telegram_username, status, created_at, accent, is_government)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).bind(
        id, name, owner || '', `X ${Number(parsed.x)} / Z ${Number(parsed.z)}`,
        Number(user.id), username || null,
        ownerUser ? Number(ownerUser.telegram_id) : null,
        ownerUsername || null, status, createdAt, accent
      ).run();
    } catch (error) {
      console.error("INSERT territory error:", error);
      return json({ ok: false, error: "Database error", details: String(error) }, 500);
    }

    if (isMainInspector) {
      if (ownerUser?.telegram_id) {
        await evaluateAchievementsForTerritory(env, id).catch(error => console.error('Achievement evaluation after main inspector city create:', error));
      }
      return json({ ok: true, message: "Territory created and approved", id, status: "approved", direct: true });
    }

    const text =
      `🏙 Новая заявка на территорию\n\n` +
      `<code>${escapeHtml(name)}</code>\n\n` +
      `${escapeHtml(normalizeUsername(owner) || owner)}\n\n` +
      `<code>${escapeHtml(formatCoordinatePair(parsed.x, parsed.z))}</code>\n\n` +
      `🙋 Заявитель: ${escapeHtml(normalizeUsername(username) || "—")}\n` +
      `Telegram ID: <code>${escapeHtml(user.id)}</code>\n\n` +
      `Выберите действие:`;

    try {
      const { response, data } = await telegram(env, "sendMessage", {
        chat_id: inspectorChatId,
        parse_mode: "HTML",
        text,
        reply_markup: { inline_keyboard: [[
          { text: "✅ Одобрить", callback_data: `territory_ok:${id}` },
          { text: "❌ Отклонить", callback_data: `territory_no:${id}` },
        ]] },
      });
      if (!response.ok || !data.ok) {
        console.error("Telegram territory notification error:", data);
        await env.DB.prepare(`DELETE FROM territories WHERE id=? AND status='pending'`).bind(id).run().catch(cleanupError=>console.error('Pending territory cleanup failed:',cleanupError));
        return json({ ok: false, error: "Telegram error" }, 502);
      }
    } catch (error) {
      console.error("Telegram notification error:", error);
      await env.DB.prepare(`DELETE FROM territories WHERE id=? AND status='pending'`).bind(id).run().catch(cleanupError=>console.error('Pending territory cleanup failed:',cleanupError));
      return json({ ok: false, error: "Failed to send Telegram notification" }, 502);
    }

    return json({ ok: true, message: "Territory request created", id, status: "pending", user: { id: user.id, username: username || null } });
  }

  return { createTerritory };
}
