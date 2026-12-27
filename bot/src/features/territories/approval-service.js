export function createTerritoryApprovalService({
  ensureWorldTables,
  ensureApprovalSessionsTable,
  telegram,
  normalizeUsername,
  parseTwoCoordinates,
  isValidWorldCoordinate,
  visualHasTag,
  evaluateAchievementsForTerritory,
  formatCoordinatePair,
  getRoleByTelegramId,
  json,
} = {}) {
async function finalizeTerritoryApproval(env, chatId, id, name, owner, x, z, isGovernment=false) {
  const nx=Number(String(x).replace(",",".")),nz=Number(String(z).replace(",","."));
  if(!name||(!isGovernment&&!owner)||!Number.isFinite(nx)||!Number.isFinite(nz)||!isValidWorldCoordinate(nx,nz)){
    try{await telegram(env,"sendMessage",{chat_id:chatId,text:"⚠️ В поле координат должно быть 2 числа. Допустимый диапазон: от −3008 до 3007."})}catch(error){console.error('Approval validation notice failed:',error)}
    return false;
  }

  const palette=["#A855F7","#22C55E","#38BDF8","#F59E0B","#EF4444","#EC4899","#14B8A6","#8B5CF6","#F97316"];
  const accent=palette[Math.floor(Math.random()*palette.length)];
  await ensureWorldTables(env);
  const ownerUsername=normalizeUsername(owner).replace(/^@/,'');
  const ownerUser=ownerUsername
    ? await env.DB.prepare(`SELECT telegram_id,telegram_username FROM users WHERE lower(replace(telegram_username,'@',''))=lower(?) AND status='verified' LIMIT 1`).bind(ownerUsername).first()
    : null;

  const result=await env.DB.prepare(`
    UPDATE territories
    SET name=?,owner_input=?,coords=?,accent=?,status='approved',
        owner_telegram_id=?,owner_telegram_username=?,is_government=?
    WHERE id=? AND status='pending'
      AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
  `).bind(
    name.trim(),isGovernment?'Multi-Punk':owner.trim(),`X ${nx} / Z ${nz}`,accent,
    isGovernment?null:(ownerUser?Number(ownerUser.telegram_id):null),
    isGovernment?null:(ownerUsername||null),isGovernment?1:0,id,
    ownerUser?.telegram_id ? Number(ownerUser.telegram_id) : -1
  ).run();

  if(!result.meta?.changes){
    try{await telegram(env,"sendMessage",{chat_id:chatId,text:"⚠️ Заявка не найдена или уже обработана."})}catch(error){console.error('Approval stale-session notice failed:',error)}
    return false;
  }

  // Approval is already committed. Complete all local post-processing before
  // attempting Telegram delivery, so a Telegram outage cannot strand the city.
  if(isGovernment){
    try{
      const governmentVisuals=await env.DB.prepare(`
        SELECT i.id,i.categories_text,c.name AS category_name
        FROM customization_items i
        LEFT JOIN customization_categories c ON c.id=i.category_id
        WHERE i.active=1 AND i.government_marker=1
        ORDER BY i.created_at DESC
      `).all();
      const marker=(governmentVisuals.results||[]).find(v=>visualHasTag(v,'метка'));
      if(marker)await env.DB.prepare(`INSERT INTO city_customization(territory_id,marker_item_id,updated_at)
        VALUES(?,?,?) ON CONFLICT(territory_id) DO UPDATE SET marker_item_id=excluded.marker_item_id,updated_at=excluded.updated_at`).bind(id,marker.id,Date.now()).run();
    }catch(error){console.error(JSON.stringify({event:'government_territory_postprocess_failed',territoryId:String(id).slice(0,80),code:'GOVERNMENT_VISUAL_INIT_FAILED'}))}
  }
  if(ownerUser?.telegram_id){
    await evaluateAchievementsForTerritory(env,id).catch(error=>console.error('Achievement evaluation after city approval:',error));
  }

  try{
    await telegram(env,"sendMessage",{
      chat_id:chatId,
      text:`✅ Город добавлен на карту\n\n🏙 ${name.trim()}\n${isGovernment?'🏛 Государственная территория':`👤 ${normalizeUsername(owner)||owner.trim()}`}\n📍 ${formatCoordinatePair(nx,nz)}`,
    });
  }catch(error){
    console.error(JSON.stringify({event:'territory_approval_notice_failed',territoryId:String(id).slice(0,80),code:'APPROVAL_TELEGRAM_NOTICE_FAILED'}));
  }
  return true;
}

function parseInspectorCityMessage(raw) {
  const lines = String(raw || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length !== 3) return null;
  const name = lines[0];
  const government = String(lines[1]).trim().toLowerCase() === 'multi-punk';
  const owner = government ? '' : (normalizeUsername(lines[1]) || lines[1]);
  const coords = parseTwoCoordinates(lines[2]);
  if (!name || (!government && !owner) || !coords) return null;
  return { name, owner, x: coords.x, z: coords.z, isGovernment: government };
}

async function startTerritoryApproval(env, chatId, territoryId) {
  await ensureApprovalSessionsTable(env);
  const territory = await env.DB.prepare(`SELECT id,name,owner_input,coords FROM territories WHERE id=? AND status='pending'`).bind(String(territoryId)).first();
  if (!territory) {
    await telegram(env, 'sendMessage', { chat_id: chatId, text: '⚠️ Заявка не найдена или уже обработана.' });
    return false;
  }
  await env.DB.prepare(`DELETE FROM territory_approval_sessions WHERE inspector_chat_id=?`).bind(String(chatId)).run();
  await env.DB.prepare(`
    INSERT INTO territory_approval_sessions(territory_id,inspector_chat_id,step,city_name,owner,x,z,updated_at)
    VALUES(?,?,1,?,?,'','',?)
    ON CONFLICT(territory_id) DO UPDATE SET inspector_chat_id=excluded.inspector_chat_id,step=1,city_name=excluded.city_name,owner=excluded.owner,x='',z='',updated_at=excluded.updated_at
  `).bind(String(territory.id),String(chatId),String(territory.name||''),String(territory.owner_input||''),Date.now()).run();
  await telegram(env, 'sendMessage', {
    chat_id: chatId,
    text: '✍️ Отправьте одним сообщением ровно 3 строки:\nНазвание территории\n@username основателя/мэра\nX Z (2 числа)\n\nДля государственной территории вместо username укажите: Multi-Punk'
  });
  return true;
}

async function handleTerritoryApprovalStep(env, message) {
  await ensureApprovalSessionsTable(env);
  const chatId = String(message.chat.id);
  const session = await env.DB.prepare(`SELECT * FROM territory_approval_sessions WHERE inspector_chat_id = ? ORDER BY updated_at DESC LIMIT 1`).bind(chatId).first();
  if (!session) return false;
  const parsed = parseInspectorCityMessage(message.text);
  if (!parsed) {
    await telegram(env, 'sendMessage', { chat_id: chatId, text: '⚠️ В поле координат должно быть 2 числа. Формат:\nНазвание территории\n@username основателя/мэра\nX Z' });
    return true;
  }
  const ok = await finalizeTerritoryApproval(env, chatId, session.territory_id, parsed.name, parsed.owner, parsed.x, parsed.z, parsed.isGovernment);
  if (ok) await env.DB.prepare('DELETE FROM territory_approval_sessions WHERE territory_id = ?').bind(session.territory_id).run();
  return true;
}

async function handleTerritoryCallback(env, callbackQuery) {
  const data = String(callbackQuery?.data || "");
  const [action, ...rest] = data.split(":");
  const id = rest.join(":");
  const actorRole = await getRoleByTelegramId(env, callbackQuery.from?.id, callbackQuery.from?.username || "");

  if (actorRole !== "main_inspector") {
    await telegram(env, "answerCallbackQuery", {
      callback_query_id: callbackQuery.id,
      text: "⛔ Недостаточно прав",
      show_alert: true,
    });
    return json({ ok: true });
  }

  if (action === "territory_no") {
    const result = await env.DB.prepare(`
      UPDATE territories SET status = 'rejected'
      WHERE id = ? AND status = 'pending'
    `).bind(id).run();
    if (Number(result.meta?.changes || 0)) {
      await env.DB.prepare('DELETE FROM territory_approval_sessions WHERE territory_id=?').bind(id).run();
    }

    await telegram(env, "answerCallbackQuery", {
      callback_query_id: callbackQuery.id,
      text: result.meta?.changes ? "Заявка отклонена" : "Заявка уже обработана",
    });

    try {
      await telegram(env, "editMessageReplyMarkup", {
        chat_id: callbackQuery.message.chat.id,
        message_id: callbackQuery.message.message_id,
        reply_markup: { inline_keyboard: [] },
      });
    } catch {}
    return json({ ok: true });
  }

  if (action === "territory_ok") {
    const territory = await env.DB.prepare(`
      SELECT id FROM territories WHERE id = ? AND status = 'pending'
    `).bind(id).first();

    if (!territory) {
      await telegram(env, "answerCallbackQuery", {
        callback_query_id: callbackQuery.id,
        text: "Заявка уже обработана",
        show_alert: true,
      });
      return json({ ok: true });
    }

    await startTerritoryApproval(env, callbackQuery.message.chat.id, id);
    await telegram(env, "answerCallbackQuery", {
      callback_query_id: callbackQuery.id,
      text: "Введите данные одним сообщением",
    });

    try {
      await telegram(env, "editMessageReplyMarkup", {
        chat_id: callbackQuery.message.chat.id,
        message_id: callbackQuery.message.message_id,
        reply_markup: { inline_keyboard: [] },
      });
    } catch {}
    return json({ ok: true });
  }

  return json({ ok: true });
}

  return {
    startTerritoryApproval,
    handleTerritoryApprovalStep,
    handleTerritoryCallback,
  };
}
