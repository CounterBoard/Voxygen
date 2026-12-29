import { createEventRules } from './rules.js';
import { createEventRemindersService } from './reminders-service.js';

export function createEventsService({
  ensureEventsTables,
  ensureWorldTables,
  ensureUserPreferenceTables,
  requireUser,
  requireMainInspector,
  getCurrentUser,
  getRoleByTelegramId,
  isTerritoryManager,
  json,
  telegram,
  normalizeUserTimezone,
  escapeHtml,
  stripMinecraftFormatting,
  formatEventTimeForUser,
  formatTerritoryCoords,
} = {}) {
  const {
    addUtcCalendarMonths,
    eventDateExceedsTwoMonths,
    calculateDiscountedPrice,
    validateEventBody,
  } = createEventRules({ normalizeUserTimezone });
  const {
    purgeExpiredEvents,
    saveEventReminder,
    deliverEventReminders,
  } = createEventRemindersService({
    ensureEventsTables,
    ensureUserPreferenceTables,
    requireUser,
    json,
    telegram,
    escapeHtml,
    stripMinecraftFormatting,
    formatEventTimeForUser,
    formatTerritoryCoords,
  });

  
  async function getEvents(request, env) {
    const url = new URL(request.url);
    const manage = url.searchParams.get('manage') === '1';
    if (manage) {
      const auth = await requireMainInspector(request, env);
      if (auth.error) return auth.error;
    }
    await ensureEventsTables(env);
    const now = Date.now();
    const viewer = await getCurrentUser(request, env);
    await purgeExpiredEvents(env, now);
    const cutoff = now - 24 * 60 * 60 * 1000;
    // Return upcoming events and events that started within the last 24 hours.
    // The frontend separates them into upcoming/past sections; older events are permanently purged above.
    const activeWhere = 'e.active=1 AND e.event_at>?';
    const rows = viewer?.id
      ? await env.DB.prepare(`SELECT e.*,COALESCE(t.name,NULLIF(e.place,'Не указано')) AS territory_name,r.id AS reminder_id,r.lead_value AS reminder_value,r.lead_unit AS reminder_unit,r.remind_at AS reminder_at,r.status AS reminder_status
          FROM events e LEFT JOIN territories t ON t.id=e.territory_id
          LEFT JOIN event_reminders r ON r.event_id=e.id AND r.telegram_id=?
          WHERE ${activeWhere} ORDER BY e.event_at ASC LIMIT 100`).bind(Number(viewer.id), cutoff).all()
      : await env.DB.prepare(`SELECT e.*,COALESCE(t.name,NULLIF(e.place,'Не указано')) AS territory_name,NULL AS reminder_id,NULL AS reminder_value,NULL AS reminder_unit,NULL AS reminder_at,NULL AS reminder_status
          FROM events e LEFT JOIN territories t ON t.id=e.territory_id
          WHERE ${activeWhere} ORDER BY e.event_at ASC LIMIT 100`).bind(cutoff).all();
    return json({ ok: true, events: (rows.results || []).map(row => ({
      ...row,
      reminder: row.reminder_id ? { id: row.reminder_id, value: Number(row.reminder_value || 0), unit: row.reminder_unit || 'minutes', remind_at: Number(row.reminder_at || 0), status: row.reminder_status || 'pending' } : null,
    })) });
  }
  

  
  async function notifyUsersOfNewEvent(env, event) {
    await ensureUserPreferenceTables(env);
    const subscribers = await env.DB.prepare(`SELECT telegram_id,timezone FROM user_preferences WHERE all_notifications=1 AND event_notifications=1
      AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=user_preferences.telegram_id)`).all();
    const title = escapeHtml(stripMinecraftFormatting(event.title || 'Ивент'));
    const place = String(stripMinecraftFormatting(event.place || '')).trim();
    for (const row of subscribers.results || []) {
      const date = formatEventTimeForUser(event.eventAt, row.timezone);
      const text = `📅 <b>Создан новый ивент</b>\n\n<b>${title}</b>\n\n🕒 ${escapeHtml(date)}${place && place !== 'Не указано' ? `\n🏙 ${escapeHtml(place)}` : ''}`;
      try {
        const result = await telegram(env, 'sendMessage', { chat_id: Number(row.telegram_id), text, parse_mode: 'HTML', disable_web_page_preview: true });
        if (!result.response.ok || !result.data?.ok) console.error('New event notification rejected by Telegram:', row.telegram_id, result.data?.error_code || result.response.status, result.data?.description || '');
      } catch (error) { console.error('New event notification failed:', row.telegram_id, error); }
    }
  }
  
  async function createEvent(request, env) {
    const auth = await requireUser(request, env);
    if (auth.error) return auth.error;
    await ensureWorldTables(env);
    let body; try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
    const parsed = validateEventBody(body);
    if (parsed.error) return json({ ok: false, error: parsed.error }, 400);
    const e = parsed.value;
    const rawInitData=String(body?.initData||request.headers?.get?.('X-Telegram-Init-Data')||'');
    const authDate=Number(new URLSearchParams(rawInitData).get('auth_date'));
    if(!Number.isSafeInteger(authDate)||authDate<=0){
      return json({ok:false,code:'EVENT_RETRY_WINDOW_UNAVAILABLE',error:'Не удалось определить срок действия Telegram-сессии. Обновите приложение и повторите попытку.'},409);
    }
    const creatorId = Number(auth.user.id);
    const deletionLock=await env.DB.prepare(`SELECT 1 AS locked FROM account_deletion_locks WHERE telegram_id=? LIMIT 1`).bind(creatorId).first();
    if(deletionLock)return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);
    const creatorRole = await getRoleByTelegramId(env, creatorId, auth.user.username || '');
    const isMainInspector = creatorRole === 'main_inspector';
    const creatorIdentity=await env.DB.prepare(`
      SELECT
        (SELECT created_at FROM users WHERE telegram_id=? LIMIT 1) AS user_created_at,
        (SELECT created_at FROM inspectors WHERE telegram_id=? LIMIT 1) AS inspector_created_at
    `).bind(creatorId,creatorId).first();
    const userCreatedAt=creatorIdentity?.user_created_at==null?null:Number(creatorIdentity.user_created_at);
    const inspectorCreatedAt=creatorIdentity?.inspector_created_at==null?null:Number(creatorIdentity.inspector_created_at);
    const accountGeneration=Number.isSafeInteger(userCreatedAt)&&userCreatedAt>0
      ? `user:${userCreatedAt}`
      : Number.isSafeInteger(inspectorCreatedAt)&&inspectorCreatedAt>0
        ? `inspector:${inspectorCreatedAt}`
        : isMainInspector ? `main:${creatorId}` : null;
    if(!accountGeneration){
      return json({ok:false,code:'ACCOUNT_GENERATION_UNAVAILABLE',error:'Не удалось подтвердить текущую учётную запись. Обновите профиль и повторите попытку.'},409);
    }
    const submittedGeneration=body?.accountGeneration==null?null:String(body.accountGeneration).trim();
    if(submittedGeneration!==null&&submittedGeneration!==accountGeneration){
      return json({ok:false,code:'ACCOUNT_GENERATION_MISMATCH',error:'Учётная запись изменилась. Обновите приложение и повторите создание ивента.'},409);
    }
    let selectedCity = null;
  
    if (e.territoryId) {
      selectedCity = await env.DB.prepare(`SELECT id,name,coords,is_government FROM territories WHERE id=? AND status='approved' LIMIT 1`).bind(e.territoryId).first();
      if (!selectedCity) return json({ ok: false, error: 'Выбранная территория не найдена' }, 404);
      if (!isMainInspector && Number(selectedCity.is_government || 0) === 1) return json({ ok: false, error: 'Нельзя создать ивент от государственной территории' }, 403);
      if (!isMainInspector) {
        const isManager = await isTerritoryManager(env, e.territoryId, creatorId);
        const member = await env.DB.prepare(`SELECT 1 AS ok FROM city_memberships WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(e.territoryId,creatorId).first();
        if (!isManager && !member) return json({ ok: false, error: 'Выбрать можно только территорию, где вы основатель/мэр или житель' }, 403);
      }
    }
  
    // The venue is always derived from a verified, allowed territory; otherwise it is explicitly unset.
    e.place = selectedCity ? String(selectedCity.name || '') : 'Не указано';
    if (!e.place) e.place = 'Не указано';
    const now = Date.now();
    // Telegram initData is accepted for at most 24 hours by verifyInitData.
    // Keep the idempotency reservation only until that same authenticated retry window ends.
    const requestExpiresAt=authDate*1000+24*60*60*1000+60*1000;
    await ensureEventsTables(env);
    const generationPrefix = `event:${accountGeneration}:`;
    const suppliedRequestKey=String(body?.requestKey||'').trim();
    const requestKey = suppliedRequestKey || (submittedGeneration===accountGeneration ? `${generationPrefix}${crypto.randomUUID()}` : crypto.randomUUID());
    if (requestKey.length < 8 || requestKey.length > 120) return json({ ok: false, error: 'Некорректный ключ отправки ивента' }, 400);
    const hasGenerationPrefix = requestKey.startsWith('event:');
    if(hasGenerationPrefix&&!requestKey.startsWith(generationPrefix)){
      return json({ok:false,code:'STALE_EVENT_REQUEST_KEY',error:'Ключ публикации относится к предыдущей учётной записи. Обновите ивенты и отправьте публикацию заново.'},409);
    }
    const payloadForHash = JSON.stringify([
      e.title, e.territoryId, e.place, e.eventAt, e.coords, e.description,
      e.imageData, e.pageUrl, e.eventTimezone,
    ]);
    const payloadDigest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payloadForHash));
    const payloadHash = [...new Uint8Array(payloadDigest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    let reservation = await env.DB.prepare(`SELECT event_id,payload_hash,status,created_at,expires_at FROM event_create_requests WHERE telegram_id=? AND request_key=? LIMIT 1`).bind(creatorId,requestKey).first();
    if(reservation){
      const reservationExpiresAt=Number(reservation.expires_at??(Number(reservation.created_at)+24*60*60*1000+60*1000));
      if(Number.isFinite(reservationExpiresAt)&&reservationExpiresAt<=now){
        return json({ok:false,code:'STALE_EVENT_REQUEST_KEY',error:'Срок защиты этой отправки истёк. Проверьте список ивентов; для новой публикации закройте и снова откройте форму.'},409);
      }
      // Legacy unprefixed requests may be replayed only when they were created
      // during this account incarnation. Account deletion removes these rows;
      // this timestamp also protects against a stale row surviving a partial legacy cleanup.
      if(!hasGenerationPrefix&&Number.isSafeInteger(userCreatedAt??inspectorCreatedAt)&&(userCreatedAt??inspectorCreatedAt)!==null&&Number(reservation.created_at)<Number(userCreatedAt??inspectorCreatedAt)){
        return json({ok:false,code:'STALE_EVENT_REQUEST_KEY',error:'Ключ публикации относится к предыдущей учётной записи. Обновите ивенты и отправьте публикацию заново.'},409);
      }
    }else{
      // New reservations require an explicit account generation and a key that
      // embeds it. Old open clients can still replay an existing legacy request,
      // but cannot create a fresh reservation under a different account incarnation.
      if(submittedGeneration!==accountGeneration||!requestKey.startsWith(generationPrefix)){
        return json({ok:false,code:'ACCOUNT_GENERATION_MISMATCH',error:'Обновите приложение, чтобы безопасно создать ивент в текущей учётной записи.'},409);
      }
      try{
        await env.DB.prepare(`INSERT OR IGNORE INTO event_create_requests(telegram_id,request_key,event_id,payload_hash,expires_at,status,created_at,updated_at)
          SELECT ?,?,?,?,?,?,'processing',?,?
          WHERE NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
            AND (
              EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND created_at=?)
              OR EXISTS(SELECT 1 FROM inspectors WHERE telegram_id=? AND created_at=?)
              OR ?=1
            )`).bind(creatorId,requestKey,crypto.randomUUID(),payloadHash,requestExpiresAt,now,now,creatorId,creatorId,userCreatedAt,creatorId,inspectorCreatedAt,isMainInspector?1:0).run();
      }catch(error){if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);throw error;}
      reservation = await env.DB.prepare(`SELECT event_id,payload_hash,status,created_at,expires_at FROM event_create_requests WHERE telegram_id=? AND request_key=? LIMIT 1`).bind(creatorId,requestKey).first();
      if(!reservation?.event_id){
        return json({ok:false,code:'ACCOUNT_GENERATION_MISMATCH',error:'Учётная запись изменилась во время публикации. Обновите ивенты и повторите попытку.'},409);
      }
    }
    // Backfill keys created by older versions without a payload fingerprint. The
    // conditional update makes competing retries agree on the first accepted body.
    if (!reservation.payload_hash) {
      try{
        await env.DB.prepare(`UPDATE event_create_requests SET payload_hash=?,updated_at=?
          WHERE telegram_id=? AND request_key=? AND payload_hash IS NULL`).bind(payloadHash,now,creatorId,requestKey).run();
      }catch(error){if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);throw error;}
      reservation = await env.DB.prepare(`SELECT event_id,payload_hash,status FROM event_create_requests WHERE telegram_id=? AND request_key=? LIMIT 1`).bind(creatorId,requestKey).first();
    }
    if (String(reservation?.payload_hash || '') !== payloadHash) {
      return json({ ok: false, error: 'Этот ключ отправки уже связан с другим содержимым ивента. Измените черновик и отправьте его заново.' }, 409);
    }
    const id = String(reservation.event_id);
    const existing = await env.DB.prepare(`SELECT id FROM events WHERE id=? LIMIT 1`).bind(id).first();
    // A completed idempotency reservation must never recreate an event after
    // the event itself has been purged. The client must use a fresh key for a
    // genuinely new publication.
    if (!existing && reservation.status === 'completed') {
      return json({ ok: false, error: 'Этот ивент уже был опубликован, но больше не хранится. Для нового ивента создайте новую отправку.' }, 409);
    }
    if (existing) {
      try{await env.DB.prepare(`UPDATE event_create_requests SET status='completed',updated_at=? WHERE telegram_id=? AND request_key=?`).bind(now,creatorId,requestKey).run();}
      catch(error){if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);throw error;}
      return json({ ok: true, id, status: 'created', replayed: true });
    }
    let inserted;
    try{
      const batch=await env.DB.batch([
        env.DB.prepare(`INSERT OR IGNORE INTO events(id,title,territory_id,place,event_at,coords,description,image_data,page_url,event_timezone,created_by,created_at,updated_at,active)
          SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,1
          WHERE NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
            AND (
              EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND created_at=?)
              OR EXISTS(SELECT 1 FROM inspectors WHERE telegram_id=? AND created_at=?)
              OR ?=1
            )
            AND (? IS NULL OR EXISTS(
              SELECT 1 FROM territories t WHERE t.id=? AND t.status='approved'
                AND (?=1 OR (
                  COALESCE(t.is_government,0)<>1
                  AND (t.owner_telegram_id=? OR EXISTS(
                    SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=?
                  ) OR EXISTS(
                    SELECT 1 FROM city_memberships cm WHERE cm.territory_id=t.id AND cm.telegram_id=?
                  ))
                ))
            ))`).bind(id,e.title,e.territoryId,e.place,e.eventAt,e.coords,e.description,e.imageData,e.pageUrl,e.eventTimezone,creatorId,now,now,creatorId,creatorId,userCreatedAt,creatorId,inspectorCreatedAt,isMainInspector?1:0,e.territoryId,e.territoryId,isMainInspector?1:0,creatorId,creatorId,creatorId),
        env.DB.prepare(`UPDATE event_create_requests SET status='completed',updated_at=? WHERE telegram_id=? AND request_key=?
          AND EXISTS(SELECT 1 FROM events WHERE id=? AND created_by=?)`).bind(now,creatorId,requestKey,id,creatorId)
      ]);
      inserted=batch[0];
    }catch(error){if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);throw error;}
    const created = await env.DB.prepare(`SELECT id FROM events WHERE id=? LIMIT 1`).bind(id).first();
    if (!created) return json({ ok: false, error: 'Не удалось сохранить ивент. Повторите отправку.' }, 500);
    if (Number(inserted.meta?.changes || 0) > 0) {
      try { await notifyUsersOfNewEvent(env, e); } catch (error) { console.error('New event notification pass failed:', error); }
    }
    return json({ ok: true, id, status: 'created', replayed: Number(inserted.meta?.changes || 0) === 0 });
  }
  
  async function updateEvent(request, env) {
    const auth = await requireUser(request, env);
    if (auth.error) return auth.error;
    await ensureWorldTables(env);
    let body; try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
    const id = String(body?.id || '').trim();
    if (!id) return json({ ok: false, error: 'Событие не найдено' }, 400);
    await ensureEventsTables(env);
    const current = await env.DB.prepare(`SELECT * FROM events WHERE id=? AND active=1 LIMIT 1`).bind(id).first();
    if (!current) return json({ ok: false, error: 'Событие не найдено' }, 404);
    if (Number(current.event_at) <= Date.now()) return json({ ok:false, error:'Прошедшие ивенты нельзя редактировать' },403);
    const creatorId=Number(auth.user.id),creatorRole=await getRoleByTelegramId(env,creatorId,auth.user.username||'');
    const isMainInspector=creatorRole==='main_inspector';
    if (!isMainInspector && Number(current.created_by)!==creatorId) return json({ ok:false,error:'Редактировать ивент может только его создатель' },403);
    const updateBody={...body};
    // Existing event dates remain editable when the date itself was not changed.
    if(body?.eventAt!==undefined&&Number(body.eventAt)===Number(current.event_at))delete updateBody.eventAt;
    const parsed = validateEventBody(updateBody, { partial: true });
    if (parsed.error) return json({ ok: false, error: parsed.error }, 400);
    const e = parsed.value;
    let selectedCity=null;
    if (e.territoryId) {
      selectedCity = await env.DB.prepare(`SELECT id,name,is_government FROM territories WHERE id=? AND status='approved' LIMIT 1`).bind(e.territoryId).first();
      if (!selectedCity) return json({ ok: false, error: 'Выбранная территория не найдена' }, 404);
      if (!isMainInspector && String(e.territoryId)!==String(current.territory_id||'')) {
        if (Number(selectedCity.is_government||0)===1) return json({ok:false,error:'Нельзя выбрать государственную территорию'},403);
        const isManager=await isTerritoryManager(env,e.territoryId,creatorId);
        const member=await env.DB.prepare(`SELECT 1 AS ok FROM city_memberships WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(e.territoryId,creatorId).first();
        if(!isManager&&!member)return json({ok:false,error:'Выбрать можно только территорию, где вы основатель/мэр или житель'},403);
      }
    }
    const nextTerritoryId=e.territoryId!==undefined?e.territoryId:current.territory_id;
    const nextPlace=e.territoryId!==undefined?(selectedCity?.name||'Не указано'):(e.place??current.place);
    const value = {
      title: e.title ?? current.title, territoryId: nextTerritoryId,
      place: nextPlace, eventAt: e.eventAt ?? Number(current.event_at), coords: e.coords ?? current.coords,
      description: e.description ?? current.description, imageData: e.imageData !== undefined ? e.imageData : current.image_data,
      pageUrl: e.pageUrl !== undefined ? e.pageUrl : current.page_url,
      eventTimezone: e.eventTimezone ?? current.event_timezone ?? 'UTC',
    };
    const now = Date.now();
    const territoryChanged=Boolean(!isMainInspector&&e.territoryId!==undefined&&e.territoryId&&String(e.territoryId)!==String(current.territory_id||''));
    let eventUpdateSql=`UPDATE events SET title=?,territory_id=?,place=?,event_at=?,coords=?,description=?,image_data=?,page_url=?,event_timezone=?,updated_at=?
      WHERE id=? AND active=1 AND (?=1 OR created_by=?)
        AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
        AND (? IS NULL OR EXISTS(SELECT 1 FROM territories WHERE id=? AND status='approved'))`;
    const eventUpdateValues=[value.title,value.territoryId,value.place,value.eventAt,value.coords,value.description,value.imageData,value.pageUrl,value.eventTimezone,now,id,isMainInspector?1:0,creatorId,creatorId,value.territoryId||null,value.territoryId||null];
    if(territoryChanged){
      eventUpdateSql+=` AND EXISTS(SELECT 1 FROM territories t WHERE t.id=? AND t.status='approved'
        AND COALESCE(t.is_government,0)<>1
        AND (t.owner_telegram_id=? OR EXISTS(
          SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=?
        ) OR EXISTS(
          SELECT 1 FROM city_memberships cm WHERE cm.territory_id=t.id AND cm.telegram_id=?
        )) )`;
      eventUpdateValues.push(value.territoryId,creatorId,creatorId,creatorId);
    }
    const eventUpdate = env.DB.prepare(eventUpdateSql).bind(...eventUpdateValues);
    if (e.eventAt !== undefined && Number(e.eventAt)!==Number(current.event_at)) {
      // Update the event and its reminder schedule atomically. Cron cannot observe a mixed state
      // with the new date but the previous remind_at (or vice versa).
      const reminderUpdate = env.DB.prepare(`UPDATE event_reminders SET remind_at=? - CASE WHEN lead_unit='hours' THEN lead_value*3600000 ELSE lead_value*60000 END,
        status=CASE WHEN (? - CASE WHEN lead_unit='hours' THEN lead_value*3600000 ELSE lead_value*60000 END)<=? THEN 'expired' ELSE 'pending' END,
        attempts=0,next_attempt_at=0,claim_token=NULL,sent_at=NULL,updated_at=? WHERE event_id=? AND status IN ('pending','sending','sent','failed','expired')
        AND changes()=1 AND EXISTS(SELECT 1 FROM events WHERE id=? AND active=1)`)
        .bind(value.eventAt,value.eventAt,now,now,id,id);
      const batch = await env.DB.batch([eventUpdate,reminderUpdate]);
      if (!Number(batch?.[0]?.meta?.changes || 0)) return json({ok:false,error:'Событие не найдено'},404);
    } else {
      const updated = await eventUpdate.run();
      if (!Number(updated.meta?.changes || 0)) return json({ok:false,error:'Событие не найдено'},404);
    }
    return json({ ok: true, id, status: 'updated' });
  }
  
  async function deleteEvent(request, env) {
    const auth = await requireUser(request, env);
    if (auth.error) return auth.error;
    await ensureWorldTables(env);
    let body; try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
    const id = String(body?.id || '').trim();
    if (!id) return json({ ok: false, error: 'Событие не найдено' }, 400);
    await ensureEventsTables(env);
    const event = await env.DB.prepare(`SELECT id,created_by,active FROM events WHERE id=? LIMIT 1`).bind(id).first();
    if (!event || Number(event.active||0)!==1) return json({ ok: false, error: 'Событие не найдено' }, 404);
    const role = await getRoleByTelegramId(env, Number(auth.user.id), auth.user.username || '');
    if (role !== 'main_inspector' && Number(event.created_by) !== Number(auth.user.id)) {
      return json({ ok:false, error:'Удалить ивент может только его создатель или главный инспектор' },403);
    }
    const accountId=Number(auth.user.id),isMainInspector=role==='main_inspector'?1:0;
    // Explicit deletion means physical removal, not a 24-hour inactive tombstone.
    // Keep the event_create_requests key while the originating form can still retry.
    // New keys are scoped to users.created_at; do not attach an old key to a new account.
    const batch = await env.DB.batch([
      env.DB.prepare(`DELETE FROM event_reminders WHERE event_id=?
        AND EXISTS(SELECT 1 FROM events WHERE id=? AND active=1
          AND (?=1 OR created_by=?)
          AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?))`)
        .bind(id,id,isMainInspector,accountId,accountId),
      env.DB.prepare(`DELETE FROM events WHERE id=? AND active=1
        AND (?=1 OR created_by=?)
        AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)`)
        .bind(id,isMainInspector,accountId,accountId),
    ]);
    if (!Number(batch?.[1]?.meta?.changes || 0)) return json({ ok: false, error: 'Событие не найдено' }, 404);
    return json({ ok: true, id, status: 'deleted' });
  }
  

  


  return {
    purgeExpiredEvents,
    getEvents,
    addUtcCalendarMonths,
    eventDateExceedsTwoMonths,
    calculateDiscountedPrice,
    validateEventBody,
    createEvent,
    updateEvent,
    deleteEvent,
    saveEventReminder,
    deliverEventReminders,
  };
}
