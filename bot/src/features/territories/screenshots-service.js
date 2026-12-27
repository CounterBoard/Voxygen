/**
 * Territory screenshot upload, moderation, listing and delivery workflows.
 *
 * The Worker retains HTTP routing and Telegram webhook dispatch. Runtime,
 * authorization, D1 initialization, notifications and response helpers are
 * injected to keep this feature independent from the Worker entry point.
 */
export function createTerritoryScreenshotsService({
  requireUser,
  requireVerifiedUser,
  ensureWorldTables,
  getRoleByTelegramId,
  getTerritoryManagerRows,
  normalizeUsername,
  isTerritoryManager,
  telegram,
  telegramMultipart,
  telegramFile,
  saveScreenshotWithMediaMessages,
  deleteScreenshotMediaMessages,
  deleteTelegramScreenshotMessages,
  evaluateAchievementsForTerritory,
  ensureUserPreferenceTables,
  sendTerritoryNotificationToUser,
  json,
  withCors,
} = {}) {
async function notifyScreenshotSubscribers(env, screenshot, photoFile = null) {
  const territoryId = String(screenshot?.territory_id || '').trim();
  const authorId = Number(screenshot?.telegram_id || 0);
  const photo = String(screenshot?.file_id || '').trim();
  if (!territoryId || !authorId || (!photo && !photoFile)) return;
  try {
    await ensureUserPreferenceTables(env);
    const recipients = await env.DB.prepare(`
      SELECT DISTINCT p.telegram_id
      FROM territory_notification_preferences p
      JOIN territories t ON t.id=p.territory_id AND t.status='approved'
      WHERE p.territory_id=? AND p.enabled=1
        AND (
          p.telegram_id=t.owner_telegram_id
          OR EXISTS(SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=p.telegram_id)
          OR EXISTS(SELECT 1 FROM city_memberships cm WHERE cm.territory_id=t.id AND cm.telegram_id=p.telegram_id)
        )
        AND NOT (
          p.telegram_id=? AND (
            p.telegram_id=t.owner_telegram_id
            OR EXISTS(SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=p.telegram_id)
          )
        )
    `).bind(territoryId, authorId).all();
    const escapeHtml = value => String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const territoryName = escapeHtml(screenshot.territory_name || '');
    const username = escapeHtml(screenshot.telegram_username || ('id' + authorId));
    const message = '📷 Новый скрин территории ' + territoryName + '\n👤 ' + username;
    await Promise.all((recipients.results || []).map(async recipient => {
      const recipientId = Number(recipient.telegram_id || 0);
      if (!recipientId) return;
      await sendTerritoryNotificationToUser(env, territoryId, recipientId, message, photoFile ? { parse_mode: 'HTML', photoFile } : { parse_mode: 'HTML', photo });
    }));
  } catch (error) {
    console.error('Territory screenshot publication notifications failed:', territoryId, error);
  }
}
async function uploadScreenshot(request, env, ctx) {
  const auth=await requireVerifiedUser(request,env);if(auth.error)return auth.error;await ensureWorldTables(env);const user=auth.user;let form;try{form=await request.formData()}catch(error){return json({ok:false,error:'Не удалось прочитать изображение',details:String(error)},400)}
  const territoryId=String(form.get('territoryId')||'').trim(),file=form.get('photo');if(!territoryId||!(file instanceof File))return json({ok:false,error:'territoryId and photo are required'},400);if(file.type!=='image/jpeg')return json({ok:false,error:'Скриншот должен быть подготовлен в формате JPEG'},400);if(file.size>10_000_000)return json({ok:false,error:'Файл слишком большой'},413);
  const territory=await env.DB.prepare(`SELECT id,name,owner_telegram_id,owner_telegram_username,is_government FROM territories WHERE id=? AND status='approved'`).bind(territoryId).first();if(!territory)return json({ok:false,error:'City not found'},404);
  const role=await getRoleByTelegramId(env,user.id,user.username);
  const isGovernment=Number(territory.is_government||0)===1;
  const managers=await getTerritoryManagerRows(env,territoryId); const founderId=Number(managers[0]?.telegram_id||territory.owner_telegram_id||0);
  const isManager=await isTerritoryManager(env,territoryId,user.id);
  if(role==='user'&&!founderId&&!isGovernment)return json({ok:false,error:'У города пока не привязан Telegram основателя/мэра'},409);
  const username=normalizeUsername(user.username)||`id${user.id}`,screenshotId=crypto.randomUUID(),status=(isGovernment||isManager)?'approved':'pending';
  // Direct publications keep their existing approval rules, but store the image in
  // the private Telegram channel and persist only the bot-scoped file identifiers.
  if(isGovernment || isManager){
    try{
      if(file.size>900000)return json({ok:false,error:'Скриншот слишком большой после сжатия'},413);
      const storageChatId=String(env.SCREENSHOT_STORAGE_CHAT_ID||'').trim();
      if(!storageChatId)return json({ok:false,error:'Хранилище скриншотов не настроено'},503);
      const storageForm=new FormData();
      storageForm.append('chat_id',storageChatId);
      storageForm.append('photo',file,'screenshot.jpg');
      const stored=await telegramMultipart(env,'sendPhoto',storageForm);
      const storedPhoto=Array.isArray(stored.data?.result?.photo)?stored.data.result.photo[stored.data.result.photo.length-1]:null;
      const storageMessageId=Number(stored.data?.result?.message_id);
      if(!stored.response?.ok || !stored.data?.ok || !storedPhoto?.file_id || !Number.isSafeInteger(storageMessageId) || storageMessageId<=0){
        console.error('Screenshot storage channel upload failed:',stored.data?.error_code||stored.response?.status,stored.data?.description||'Telegram did not return reusable photo/message identifiers');
        return json({ok:false,error:'Не удалось сохранить скриншот в Telegram'},502);
      }
      const authorNickname=String((await env.DB.prepare(`SELECT mc_nickname FROM users WHERE telegram_id=? LIMIT 1`).bind(Number(user.id)).first())?.mc_nickname||'').trim()||null;
      const screenshotStatement=env.DB.prepare(`INSERT INTO screenshots(id,territory_id,telegram_id,telegram_username,author_mc_nickname,file_id,file_unique_id,status,image_data,created_at,moderated_by,moderated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).bind(screenshotId,territoryId,Number(user.id),username,authorNickname,storedPhoto.file_id,storedPhoto.file_unique_id||null,'approved',null,Date.now(),Number(user.id),Date.now());
      const storageMessage={chatId:storageChatId,messageId:storageMessageId,kind:'storage'};
      try{
        await saveScreenshotWithMediaMessages(env,screenshotStatement,screenshotId,[storageMessage]);
      }catch(error){
        const cleanup=await deleteScreenshotMediaMessages?.(env,screenshotId).catch(()=>null);
        if(!cleanup?.attempted) await deleteTelegramScreenshotMessages?.(env,[storageMessage]).catch(()=>{});
        throw error;
      }
      if(!isGovernment){
        await evaluateAchievementsForTerritory(env,territoryId).catch(error=>console.error('Achievement evaluation after direct screenshot approval:',error));
        const notificationTask=notifyScreenshotSubscribers(env, { territory_id: territoryId, telegram_id: Number(user.id), telegram_username: username, territory_name: territory.name, file_id: storedPhoto.file_id });
        if(typeof ctx?.waitUntil==='function') ctx.waitUntil(notificationTask);
        else await notificationTask;
      }
      return json({ok:true,screenshot:{id:screenshotId,status:'approved',url:`/api/screenshots/${screenshotId}`}});
    }catch(error){
      console.error('Direct screenshot upload error:',error);
      return json({ok:false,error:isGovernment?'Не удалось сохранить скриншот государственной территории':'Не удалось сохранить скриншот'},500);
    }
  }
  let tgData=null;
  if(status==='pending'){
    const targets=[...new Set(managers.map(m=>Number(m.telegram_id)).filter(Boolean))];
    if(!targets.length) return json({ok:false,error:'У города пока нет Telegram основателя/мэра'},409);
    const sentMessages = await Promise.all(targets.map(async targetId => {
      try {
        const tgForm = new FormData();
        tgForm.append('chat_id', String(targetId));
        tgForm.append('photo', file, 'screenshot.jpg');
        tgForm.append('caption', '📷 Новый скриншот\n\n👤 ' + username + '\n🏙 ' + territory.name + '\n\nВыберите действие:');
        const { response, data } = await telegramMultipart(env,'sendPhoto',tgForm);
        if (!response.ok || !data?.ok) return null;
        const messageId=Number(data.result?.message_id);
        if(!Number.isSafeInteger(messageId)||messageId<=0){
          console.error('Screenshot moderation photo did not return message_id for manager:',targetId);
          return { data, chatId:String(targetId), messageId:null };
        }
        try {
          await telegram(env, 'editMessageReplyMarkup', {
            chat_id: targetId, message_id: messageId,
            reply_markup: { inline_keyboard: [[
              { text: '✅ Одобрить', callback_data: 'screenshot_ok:' + screenshotId },
              { text: '❌ Отклонить', callback_data: 'screenshot_no:' + screenshotId },
            ]] },
          });
        } catch (error) { console.error('Screenshot moderation buttons error:', error); }
        return { data, chatId:String(targetId), messageId };
      } catch (error) {
        console.error('Screenshot manager notification error:', targetId, error);
        return null;
      }
    }));
    const sentCopies=sentMessages.filter(Boolean);
    const validCopies=sentCopies.filter(message=>Number.isSafeInteger(message.messageId)&&message.messageId>0);
    const mediaMessages=validCopies.map(message=>({chatId:message.chatId,messageId:message.messageId,kind:'moderation'}));
    if(!sentCopies.length) return json({ok:false,error:'Не удалось отправить скриншот основателям/мэрам'},502);
    if(mediaMessages.length!==sentCopies.length){
      await deleteTelegramScreenshotMessages?.(env,mediaMessages).catch(()=>{});
      return json({ok:false,error:'Telegram не вернул идентификаторы всех сообщений модерации'},502);
    }
    tgData = sentCopies[0].data;
    // Keep the first successful message's bot-scoped file_id for lazy gallery retrieval.
    const photo=Array.isArray(tgData.result?.photo)?tgData.result.photo[tgData.result.photo.length-1]:null;
    if(!photo?.file_id){
      await deleteTelegramScreenshotMessages?.(env,mediaMessages).catch(()=>{});
      return json({ok:false,error:'Telegram did not return file_id'},502);
    }
    // Telegram stores the uploaded photos already; avoid a second synchronous download.
    const imageData=null;
    const authorNickname=String((await env.DB.prepare(`SELECT mc_nickname FROM users WHERE telegram_id=? LIMIT 1`).bind(Number(user.id)).first())?.mc_nickname||'').trim()||null;
    const screenshotStatement=env.DB.prepare(`INSERT INTO screenshots(id,territory_id,telegram_id,telegram_username,author_mc_nickname,file_id,file_unique_id,status,image_data,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(screenshotId,territoryId,Number(user.id),username,authorNickname,photo.file_id,photo.file_unique_id||null,status,imageData,Date.now());
    try{
      await saveScreenshotWithMediaMessages(env,screenshotStatement,screenshotId,mediaMessages);
    }catch(error){
      const cleanup=await deleteScreenshotMediaMessages?.(env,screenshotId).catch(()=>null);
      if(!cleanup?.attempted) await deleteTelegramScreenshotMessages?.(env,mediaMessages).catch(()=>{});
      throw error;
    }
  }
  return json({ok:true,screenshot:{id:screenshotId,status,url:`/api/screenshots/${screenshotId}`}});
}
async function getScreenshots(request, env, url) {
  await ensureWorldTables(env);
  const territoryId = url.searchParams.get("territoryId");
  if (!territoryId) return json({ ok: false, error: "territoryId is required" }, 400);

  const rows = await env.DB.prepare(`
    SELECT s.id, s.territory_id, s.telegram_id, s.telegram_username, s.status, s.created_at, COALESCE(s.author_mc_nickname,u.mc_nickname) AS mc_nickname, EXISTS(SELECT 1 FROM inspectors i WHERE i.telegram_id=s.telegram_id) AS is_inspector
    FROM screenshots s JOIN territories t ON t.id=s.territory_id AND t.status='approved' LEFT JOIN users u ON u.telegram_id=s.telegram_id
    WHERE s.territory_id = ? AND s.status = 'approved'
    ORDER BY s.created_at DESC
  `).bind(territoryId).all();

  const base = new URL(request.url).origin;
  const mainInspectorIdentity = String(env.INSPECTOR_CHAT_ID || '').trim();
  const isMainInspectorAuthor = row => {
    if (!mainInspectorIdentity) return false;
    if (/^-?\d+$/.test(mainInspectorIdentity)) return String(row.telegram_id) === mainInspectorIdentity;
    return String(row.telegram_username || '').replace(/^@+/, '').toLowerCase() === mainInspectorIdentity.replace(/^@+/, '').toLowerCase();
  };
  return json({
    ok: true,
    screenshots: (rows.results || []).map((row) => ({
      ...row,
      is_inspector: Boolean(Number(row.is_inspector || 0) === 1 || isMainInspectorAuthor(row)),
      url: `${base}/api/screenshots/${row.id}`,
      author: row.mc_nickname || row.telegram_username || `id${row.telegram_id}`,
    })),
  });
}

async function moderateScreenshot(request, env, screenshotId, approve) {
  const auth = await requireUser(request, env);
  if (auth.error) return auth.error;
  await ensureWorldTables(env);
  if (typeof approve !== 'boolean') {
    let body; try { body = await request.json(); } catch { return json({ok:false,error:'Invalid JSON'},400); }
    if (typeof body?.approve === 'boolean') approve = body.approve;
    else if (body?.status === 'approved') approve = true;
    else if (body?.status === 'rejected') approve = false;
    else return json({ok:false,error:'Укажите approve: true или false'},400);
  }

  const screenshot = await env.DB.prepare(`
    SELECT s.*, t.owner_telegram_id, t.requested_by_id, t.name AS territory_name
    FROM screenshots s
    JOIN territories t ON t.id = s.territory_id
    WHERE s.id = ?
  `).bind(screenshotId).first();

  if (!screenshot) return json({ ok: false, error: "Screenshot not found" }, 404);
  if (screenshot.status !== 'pending') return json({ok:false,error:'Скриншот уже обработан'},409);

  const role = await getRoleByTelegramId(env, auth.user.id, auth.user.username);
  const isFounder = await isTerritoryManager(env,screenshot.territory_id,auth.user.id);

  if (role !== "main_inspector" && !isFounder) {
    return json({ ok: false, error: "Forbidden" }, 403);
  }
  if (approve && String(screenshot.telegram_id) === String(auth.user.id) && !isFounder) {
    return json({ ok: false, error: "Нельзя одобрить собственный скриншот; дождитесь основателя/мэра" }, 403);
  }

  const changed = await env.DB.prepare(`
    UPDATE screenshots
    SET status = ?, moderated_by = ?, moderated_at = ?
    WHERE id = ? AND status = 'pending'
      AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
      AND (
      ?=1 OR EXISTS(SELECT 1 FROM territories t JOIN users u ON u.telegram_id=? AND u.status='verified'
        AND trim(COALESCE(u.mc_nickname,''))<>'' WHERE t.id=screenshots.territory_id AND t.status='approved'
        AND (t.owner_telegram_id=u.telegram_id OR EXISTS(
          SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=u.telegram_id)))
    )
  `).bind(
    approve ? "approved" : "rejected",
    Number(auth.user.id),
    Date.now(),
    screenshotId,
    Number(auth.user.id),
    role === 'main_inspector' ? 1 : 0,
    Number(auth.user.id)
  ).run();
  if (!Number(changed.meta?.changes || 0)) return json({ok:false,error:'Скриншот уже обработан'},409);

  if(approve) {
    await evaluateAchievementsForTerritory(env, screenshot.territory_id).catch(error=>console.error('Achievement evaluation after screenshot:',error));
    await notifyScreenshotSubscribers(env, screenshot);
  } else {
    // Rejected media has no ongoing product purpose: remove the complete row,
    // including both the Telegram file reference and any legacy inline payload.
    await env.DB.prepare(`DELETE FROM screenshots WHERE id=? AND status='rejected'`).bind(screenshotId).run();
    await deleteScreenshotMediaMessages?.(env,screenshotId).catch(error=>console.warn('Telegram screenshot media cleanup failed:',String(error?.message||error)));
  }
  return json({ ok: true, status: approve ? "approved" : "rejected" });
}

async function deleteScreenshot(request, env, screenshotId) {
  const auth=await requireUser(request,env);if(auth.error)return auth.error;await ensureWorldTables(env);
  const row=await env.DB.prepare(`SELECT s.id,s.territory_id,s.telegram_id,t.owner_telegram_id,t.is_government FROM screenshots s JOIN territories t ON t.id=s.territory_id WHERE s.id=? AND s.status='approved'`).bind(screenshotId).first();
  if(!row)return json({ok:false,error:'Screenshot not found'},404);
  const role=await getRoleByTelegramId(env,auth.user.id,auth.user.username);
  const isAuthor=String(row.telegram_id)===String(auth.user.id);
  const isMainInspector=role==='main_inspector';
  const isManager=Number(row.is_government||0)===0&&await isTerritoryManager(env,row.territory_id,auth.user.id);
  if(!isMainInspector&&!isAuthor&&!isManager){
    if(Number(row.is_government||0)===1)return json({ok:false,error:'Удалить скрин государственной территории может только его автор или главный инспектор'},403);
    return json({ok:false,error:'Удалить скрин может только его автор, основатель/мэр или главный инспектор'},403);
  }
  const deleted=await env.DB.prepare(`DELETE FROM screenshots WHERE id=? AND status='approved'
    AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
    AND (
    ?=1 OR screenshots.telegram_id=? OR EXISTS(SELECT 1 FROM territories t JOIN users u ON u.telegram_id=? AND u.status='verified'
      AND trim(COALESCE(u.mc_nickname,''))<>'' WHERE t.id=screenshots.territory_id AND t.status='approved'
      AND COALESCE(t.is_government,0)<>1 AND (t.owner_telegram_id=u.telegram_id OR EXISTS(
        SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=u.telegram_id)))
  )`).bind(screenshotId,Number(auth.user.id),role==='main_inspector'?1:0,Number(auth.user.id),Number(auth.user.id)).run();
  if(!deleted.meta?.changes)return json({ok:false,error:'Права доступа изменились или скриншот уже удалён'},409);
  await deleteScreenshotMediaMessages?.(env,screenshotId).catch(error=>console.warn('Telegram screenshot media cleanup failed:',String(error?.message||error)));
  return json({ok:true});
}

async function serveScreenshot(request, env, screenshotId) {
  const row = await env.DB.prepare(`
    SELECT s.file_id, s.status, s.image_data FROM screenshots s JOIN territories t ON t.id=s.territory_id AND t.status='approved' WHERE s.id = ?
  `).bind(screenshotId).first();

  if (!row || row.status !== "approved") {
    return new Response("Not found", { status: 404 });
  }

  if (row.image_data) {
    try {
      const binary=atob(row.image_data);
      const bytes=new Uint8Array(binary.length);
      for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
      return withCors(new Response(bytes,{status:200,headers:{'Content-Type':'image/jpeg','Cache-Control':'no-store'}}));
    } catch(error) { console.error('Cached screenshot decode error:',error); }
  }

  const tg = await telegram(env, "getFile", { file_id: row.file_id });
  if (!tg.data?.ok || !tg.data.result?.file_path) {
    return new Response("Telegram file not found", { status: 404 });
  }

  const filePath = tg.data.result.file_path;
  const response = await telegramFile(env,filePath);
  if (!response.ok) return new Response("Image not found", { status: 404 });

  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  return withCors(new Response(response.body, {
    status: response.status,
    headers,
  }));
}

async function handleScreenshotCallback(env, callbackQuery) {
  const [action, screenshotId] = String(callbackQuery.data || "").split(":");
  if (!["screenshot_ok", "screenshot_no"].includes(action) || !screenshotId) {
    return json({ ok: true });
  }
  await ensureWorldTables(env);

  const screenshot = await env.DB.prepare(`
    SELECT s.*, t.owner_telegram_id, t.requested_by_id, t.name AS territory_name
    FROM screenshots s JOIN territories t ON t.id = s.territory_id
    WHERE s.id = ?
  `).bind(screenshotId).first();

  if (!screenshot) {
    await telegram(env, "answerCallbackQuery", {
      callback_query_id: callbackQuery.id,
      text: "Скриншот не найден",
      show_alert: true,
    });
    return json({ ok: true });
  }

  const actorId = String(callbackQuery.from?.id || "");
  const deletionLock = await env.DB.prepare(
    "SELECT 1 AS locked FROM account_deletion_locks WHERE telegram_id = ? LIMIT 1"
  ).bind(Number(actorId)).first();
  if (deletionLock) {
    await telegram(env, "answerCallbackQuery", {
      callback_query_id: callbackQuery.id,
      text: "Аккаунт находится в процессе удаления",
      show_alert: true,
    });
    return json({ ok: true });
  }
  const role = await getRoleByTelegramId(env, actorId, callbackQuery.from?.username || "");
  const isFounder = await isTerritoryManager(env,screenshot.territory_id,actorId);

  if (role !== "main_inspector" && !isFounder) {
    await telegram(env, "answerCallbackQuery", {
      callback_query_id: callbackQuery.id,
      text: "⛔ Недостаточно прав",
      show_alert: true,
    });
    return json({ ok: true });
  }

  const approved = action === "screenshot_ok";
  if (approved && String(screenshot.telegram_id) === actorId && !isFounder) {
    await telegram(env, "answerCallbackQuery", { callback_query_id: callbackQuery.id, text: "Нельзя одобрить собственный скриншот; дождитесь основателя/мэра", show_alert: true });
    return json({ ok: true });
  }
  const changed = await env.DB.prepare(`
    UPDATE screenshots
    SET status = ?, moderated_by = ?, moderated_at = ?
    WHERE id = ? AND status = 'pending'
      AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
      AND (
      ?=1 OR EXISTS(SELECT 1 FROM territories t JOIN users u ON u.telegram_id=? AND u.status='verified'
        AND trim(COALESCE(u.mc_nickname,''))<>'' WHERE t.id=screenshots.territory_id AND t.status='approved'
        AND (t.owner_telegram_id=u.telegram_id OR EXISTS(
          SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=u.telegram_id)))
    )
  `).bind(approved ? "approved" : "rejected", Number(actorId), Date.now(), screenshotId,
    Number(actorId), role === 'main_inspector' ? 1 : 0, Number(actorId)).run();
  if (!Number(changed.meta?.changes || 0)) {
    await telegram(env, "answerCallbackQuery", {
      callback_query_id: callbackQuery.id,
      text: "Этот скриншот уже обработан",
      show_alert: true,
    });
    return json({ ok: true, alreadyProcessed: true });
  }

  await telegram(env, "answerCallbackQuery", {
    callback_query_id: callbackQuery.id,
    text: approved ? "Скриншот одобрен" : "Скриншот отклонён",
  });

  try {
    await telegram(env, "editMessageReplyMarkup", {
      chat_id: callbackQuery.message.chat.id,
      message_id: callbackQuery.message.message_id,
      reply_markup: { inline_keyboard: [] },
    });
  } catch {}

  if (approved) {
    await evaluateAchievementsForTerritory(env, screenshot.territory_id).catch(error=>console.error('Achievement evaluation after screenshot callback:',error));
    await notifyScreenshotSubscribers(env, screenshot);
  } else {
    // The moderation callback is the second rejection path; apply the same
    // immediate-retention rule as the HTTP moderation endpoint.
    await env.DB.prepare(`DELETE FROM screenshots WHERE id=? AND status='rejected'`).bind(screenshotId).run();
    await deleteScreenshotMediaMessages?.(env,screenshotId).catch(error=>console.warn('Telegram screenshot media cleanup failed:',String(error?.message||error)));
  }

  return json({ ok: true });
}

  return {
    uploadScreenshot,
    getScreenshots,
    moderateScreenshot,
    deleteScreenshot,
    serveScreenshot,
    handleScreenshotCallback,
  };
}
