export function createUserRegistrationService({
  requireUser,
  ensureWorldTables,
  json,
  normalizeUsername,
  escapeHtml,
  telegram,
  getRoleByTelegramId,
  syncGeyserSkinForUser,
  notifyPendingInvitesForUser,
} = {}) {
async function claimNickname(request, env) {
  const auth = await requireUser(request, env);
  if (auth.error) return auth.error;

  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Invalid JSON" }, 400); }

  const nickname = String(body?.nickname || "").trim();
  if (!nickname) return json({ ok: false, error: "Nickname is required" }, 400);

  try {
    await ensureWorldTables(env);
    const telegramId=Number(auth.user.id);
    const deletionLock=await env.DB.prepare(`SELECT 1 AS locked FROM account_deletion_locks WHERE telegram_id=? LIMIT 1`).bind(telegramId).first();
    if(deletionLock)return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);
    const duplicateNickname=await env.DB.prepare(`SELECT telegram_id FROM users WHERE lower(trim(mc_nickname))=lower(trim(?)) AND telegram_id<>? AND status<>'removed' LIMIT 1`).bind(nickname,telegramId).first();
    if(duplicateNickname)return json({ok:false,error:'Этот ник уже привязан к другому Telegram аккаунту'},409);
    const registration = await env.DB.prepare(`
      INSERT INTO users (telegram_id, telegram_username, mc_nickname, status, created_at)
      VALUES (?, ?, ?, 'pending', ?)
      ON CONFLICT(telegram_id) DO UPDATE SET
        telegram_username = excluded.telegram_username,
        mc_nickname = excluded.mc_nickname,
        status = 'pending',
        xuid = NULL,
        skin_texture_id = NULL
      WHERE users.status <> 'verified'
    `).bind(telegramId, auth.user.username || null, nickname, Date.now()).run();
    if (Number(registration.meta?.changes || 0) === 0) {
      return json({ ok: false, error: "Аккаунт уже подтверждён" }, 409);
    }

    const inspectorChatId = String(env.INSPECTOR_CHAT_ID || "").trim();
    if (!inspectorChatId) return json({ ok: false, error: "INSPECTOR_CHAT_ID is not configured" }, 500);

    const username = normalizeUsername(auth.user.username) || "без username";
    const text =
      `🧑 Новая заявка на регистрацию\n\n` +
      `🎮 Никнейм\n<code>${escapeHtml(nickname)}</code>\n\n` +
      `👤 ${escapeHtml(username)}\n` +
      `Telegram ID: <code>${escapeHtml(auth.user.id)}</code>\n\n` +
      `Выберите действие:`;

    const sent = await telegram(env, "sendMessage", {
      chat_id: inspectorChatId, parse_mode: "HTML", text,
      reply_markup: { inline_keyboard: [[
        { text: "✅ Одобрить", callback_data: `nickname_ok:${auth.user.id}` },
        { text: "❌ Отклонить", callback_data: `nickname_no:${auth.user.id}` },
      ]] },
    });
    if (!sent.response.ok || !sent.data.ok) {
      console.error("Telegram nickname notification error:", sent.data);
      return json({ ok: false, error: "Не удалось отправить заявку инспектору", telegram: sent.data }, 502);
    }
    return json({ ok: true, status: "pending" });
  } catch (error) {
    if (/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error))) return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);
    if (/mc_nickname already claimed|UNIQUE constraint failed: users\.mc_nickname/i.test(String(error?.message||error))) return json({ ok: false, error: "Этот ник уже привязан к другому Telegram аккаунту" }, 409);
    return json({ ok: false, error: "Database error", details: String(error) }, 500);
  }
}

async function handleNicknameCallback(env, callbackQuery, approved) {
  const actorId = String(callbackQuery.from?.id || "");
  const actorTelegramId = Number(actorId);
  const actorDeletionLock = Number.isSafeInteger(actorTelegramId) && actorTelegramId > 0
    ? await env.DB.prepare("SELECT 1 AS locked FROM account_deletion_locks WHERE telegram_id = ? LIMIT 1").bind(actorTelegramId).first()
    : null;
  if (actorDeletionLock) {
    await telegram(env, "answerCallbackQuery", { callback_query_id: callbackQuery.id, text: "Аккаунт находится в процессе удаления", show_alert: true });
    return json({ ok: true, ignored: true, reason: "account_deletion_in_progress" });
  }
  const role = await getRoleByTelegramId(env, actorId, callbackQuery.from?.username || "");
  if (role !== "main_inspector" && role !== "inspector") {
    await telegram(env, "answerCallbackQuery", { callback_query_id: callbackQuery.id, text: "⛔ Недостаточно прав", show_alert: true });
    return json({ ok: true });
  }
  const callbackData = String(callbackQuery.data || '');
  const action = callbackData.split(':')[0];
  if (action !== 'nickname_ok' && action !== 'nickname_no') {
    await telegram(env, "answerCallbackQuery", { callback_query_id: callbackQuery.id, text: "Неизвестное действие", show_alert: true });
    return json({ ok: true, ignored: true, reason: "invalid_nickname_action" });
  }
  const decisionApproved = action === 'nickname_ok';
  const parts = callbackData.split(":");
  const telegramId = Number(parts[1]);
  if (!Number.isSafeInteger(telegramId) || telegramId <= 0) return json({ ok: false, error: "Invalid Telegram ID" }, 400);
  const status = decisionApproved ? "verified" : "rejected";
  let result;
  try{
    result=await env.DB.prepare(
      "UPDATE users SET status = ? WHERE telegram_id = ? AND status = 'pending' AND NOT EXISTS (SELECT 1 FROM account_deletion_locks WHERE telegram_id = ?)"
    ).bind(status, telegramId, actorTelegramId).run();
  }catch(error){
    if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error))){
      await telegram(env,"answerCallbackQuery",{callback_query_id:callbackQuery.id,text:"Аккаунт находится в процессе удаления",show_alert:true});
      return json({ok:true,ignored:true,reason:"account_deletion_in_progress"});
    }
    if(/mc_nickname already claimed|UNIQUE constraint failed: users\.mc_nickname/i.test(String(error?.message||error))){
      await telegram(env,"answerCallbackQuery",{callback_query_id:callbackQuery.id,text:"Этот Minecraft никнейм уже привязан к другому аккаунту",show_alert:true});
      return json({ok:true,ignored:true,reason:"nickname_already_claimed"});
    }
    throw error;
  }

  const currentUser = await env.DB.prepare(
    "SELECT mc_nickname, status FROM users WHERE telegram_id = ?"
  ).bind(telegramId).first();

  const changed = Number(result.meta?.changes || 0) > 0;
  const actuallyVerified = currentUser?.status === "verified";
  const callbackText = decisionApproved
    ? (actuallyVerified ? "Ник подтверждён" : "Заявка уже обработана")
    : (changed ? "Заявка отклонена" : currentUser?.status === "verified" ? "Пользователь уже подтверждён; откройте управление пользователями" : "Заявка уже обработана");

  await telegram(env, "answerCallbackQuery", {
    callback_query_id: callbackQuery.id,
    text: callbackText
  });
  try { await telegram(env, "editMessageReplyMarkup", { chat_id: callbackQuery.message.chat.id, message_id: callbackQuery.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch {}
  if (decisionApproved && changed && actuallyVerified && currentUser?.mc_nickname) {
    try {
      await telegram(env, "sendMessage", {
        chat_id: telegramId,
        text: `✅ Ваш никнейм <code>${escapeHtml(currentUser.mc_nickname)}</code> подтверждён инспектором.`,
        parse_mode: "HTML"
      });
    } catch (error) { console.error("Could not notify nickname applicant:", error); }
  } else if (!decisionApproved && changed && currentUser?.status === 'rejected') {
    try {
      await telegram(env, "sendMessage", {
        chat_id: telegramId,
        text: "❌ Заявка на регистрацию отклонена инспектором."
      });
    } catch (error) { console.error("Could not notify nickname applicant:", error); }
  }
  if (decisionApproved && changed && actuallyVerified) {
    try { await syncGeyserSkinForUser(env,telegramId,currentUser?.mc_nickname,null); } catch(error){ console.error('Geyser skin sync after nickname approval:',error); }
    await notifyPendingInvitesForUser(env, telegramId);
  }
  return json({ ok: true });
}

  return { claimNickname, handleNicknameCallback };
}
