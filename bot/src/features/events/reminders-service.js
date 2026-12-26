export function createEventRemindersService({
  ensureEventsTables,
  ensureUserPreferenceTables,
  requireUser,
  json,
  telegram,
  escapeHtml,
  stripMinecraftFormatting,
  formatEventTimeForUser,
  formatTerritoryCoords,
} = {}) {
  async function purgeExpiredEvents(env, at = Date.now()) {
    await ensureEventsTables(env);
    const cutoff = Number(at || Date.now()) - 24 * 60 * 60 * 1000;
    // Keep reminder/event/request cleanup atomic so a failed statement cannot leave
    // expired events without their reminders (or remove reminders while retaining events).
    const batch = await env.DB.batch([
      env.DB.prepare(`DELETE FROM event_reminders WHERE event_id IN (SELECT id FROM events WHERE (active=0 AND updated_at<=?) OR event_at<=?)`).bind(cutoff,cutoff),
      env.DB.prepare(`DELETE FROM events WHERE (active=0 AND updated_at<=?) OR event_at<=?`).bind(cutoff,cutoff),
      env.DB.prepare(`DELETE FROM event_create_requests WHERE created_at<? AND (status<>'completed' OR NOT EXISTS(SELECT 1 FROM events e WHERE e.id=event_create_requests.event_id))`).bind(Number(at || Date.now()) - 30 * 24 * 60 * 60 * 1000),
    ]);
    return Number(batch?.[1]?.meta?.changes || 0);
  }

  async function saveEventReminder(request, env, remove = false) {
    const auth = await requireUser(request, env);
    if (auth.error) return auth.error;
    let body; try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
    const eventId = String(body?.eventId || '').trim();
    if (!eventId) return json({ ok: false, error: 'Событие не найдено' }, 400);
    await ensureEventsTables(env);
    if (remove) {
      await env.DB.prepare(`DELETE FROM event_reminders WHERE event_id=? AND telegram_id=?`).bind(eventId,Number(auth.user.id)).run();
      return json({ ok: true, removed: true });
    }
    const deletionLock=await env.DB.prepare(`SELECT 1 AS locked FROM account_deletion_locks WHERE telegram_id=? LIMIT 1`).bind(Number(auth.user.id)).first();
    if(deletionLock)return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);
    const value = Number(body?.value);
    const unit = String(body?.unit || 'minutes') === 'hours' ? 'hours' : 'minutes';
    if (!Number.isSafeInteger(value) || value < 1 || value > 10000) return json({ ok: false, error: 'Укажите число от 1 до 10000' }, 400);
    const event = await env.DB.prepare(`SELECT id,title,event_at FROM events WHERE id=? AND active=1 LIMIT 1`).bind(eventId).first();
    if (!event) return json({ ok: false, error: 'Событие не найдено' }, 404);
    const eventAt = Number(event.event_at), remindAt = eventAt - value * (unit === 'hours' ? 3600000 : 60000), now = Date.now();
    if (eventAt <= now || remindAt <= now) return json({ ok: false, error: 'Это время напоминания уже прошло' }, 400);
    const id = crypto.randomUUID();
    try{
      const persisted=await env.DB.prepare(`INSERT INTO event_reminders(id,event_id,telegram_id,lead_value,lead_unit,remind_at,status,attempts,next_attempt_at,claim_token,created_at,updated_at,sent_at)
        SELECT ?,?,?,?,?,?,'pending',0,0,NULL,?,?,NULL
        WHERE NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
          AND EXISTS(SELECT 1 FROM events WHERE id=? AND active=1 AND event_at=? AND event_at>? AND event_at-?>?)
        ON CONFLICT(event_id,telegram_id) DO UPDATE SET lead_value=excluded.lead_value,lead_unit=excluded.lead_unit,remind_at=excluded.remind_at,status='pending',attempts=0,next_attempt_at=0,claim_token=NULL,updated_at=excluded.updated_at,sent_at=NULL`)
        .bind(id,eventId,Number(auth.user.id),value,unit,remindAt,now,now,Number(auth.user.id),eventId,eventAt,now, value*(unit==='hours'?3600000:60000),now).run();
      if(!persisted.meta?.changes)return json({ok:false,error:'Событие изменилось или время напоминания уже прошло. Обновите данные.'},409);
    }catch(error){if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);throw error;}
    const saved = await env.DB.prepare(`SELECT id,lead_value,lead_unit,remind_at,status FROM event_reminders WHERE event_id=? AND telegram_id=?`).bind(eventId,Number(auth.user.id)).first();
    return json({ ok: true, reminder: saved });
  }

  async function deliverEventReminders(env, at = Date.now()) {
    await ensureEventsTables(env);
    await ensureUserPreferenceTables(env);
    const now = Number(at || Date.now());
    await env.DB.prepare(`UPDATE event_reminders SET status='expired',claim_token=NULL,updated_at=?
      WHERE status IN ('pending','sending') AND NOT EXISTS(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=event_reminders.telegram_id) AND event_id IN (SELECT id FROM events WHERE active=0 OR event_at<=?)`).bind(now,now).run();
    // Recover stale claims with a delay. A Worker deployment must not cause an immediate retry storm.
    const staleLeaseAt = now - 5 * 60 * 1000;
    const stale = await env.DB.prepare(`SELECT id,attempts FROM event_reminders WHERE status='sending' AND updated_at<? AND NOT EXISTS(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=event_reminders.telegram_id) LIMIT 100`).bind(staleLeaseAt).all();
    for (const row of stale.results || []) {
      const attempts = Number(row.attempts || 0) + 1;
      const delay = Math.min(60_000 * (2 ** Math.max(0, attempts - 1)), 30 * 60 * 1000);
      await env.DB.prepare(`UPDATE event_reminders SET status=?,attempts=?,next_attempt_at=?,claim_token=NULL,updated_at=?
        WHERE id=? AND status='sending' AND updated_at<? AND NOT EXISTS(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=event_reminders.telegram_id)`).bind(attempts >= 8 ? 'failed' : 'pending',attempts,now+delay,now,row.id,staleLeaseAt).run();
    }
    const due = await env.DB.prepare(`SELECT r.id,r.telegram_id,r.event_id
      FROM event_reminders r JOIN events e ON e.id=r.event_id
      WHERE r.status='pending' AND NOT EXISTS(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=r.telegram_id) AND r.remind_at<=? AND r.next_attempt_at<=? AND e.active=1 AND e.event_at>?
      ORDER BY r.remind_at ASC LIMIT 50`).bind(now,now,now).all();
    for (const item of due.results || []) {
      const claimToken = crypto.randomUUID();
      const claim = await env.DB.prepare(`UPDATE event_reminders SET status='sending',claim_token=?,updated_at=?
        WHERE id=? AND status='pending' AND next_attempt_at<=? AND NOT EXISTS(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=event_reminders.telegram_id)`).bind(claimToken,now,item.id,now).run();
      if (!claim.meta?.changes) continue;
      // Re-read after the atomic claim. Event edits/deletes may have raced with queue discovery.
      const fresh = await env.DB.prepare(`SELECT r.id,r.telegram_id,r.event_id,r.attempts,r.remind_at,
          e.title,e.place,e.coords,e.description,e.event_at,e.active,e.event_timezone,
          t.name AS territory_name,p.timezone AS user_timezone
        FROM event_reminders r JOIN events e ON e.id=r.event_id
        LEFT JOIN territories t ON t.id=e.territory_id
        LEFT JOIN user_preferences p ON p.telegram_id=r.telegram_id
        WHERE r.id=? AND r.status='sending' AND r.claim_token=? AND NOT EXISTS(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=r.telegram_id) LIMIT 1`).bind(item.id,claimToken).first();
      if (!fresh) continue;
      const eventAt = Number(fresh.event_at || 0);
      if (Number(fresh.active) !== 1 || eventAt <= now || Number(fresh.remind_at) > now) {
        await env.DB.prepare(`UPDATE event_reminders SET status=?,claim_token=NULL,updated_at=?
          WHERE id=? AND status='sending' AND claim_token=? AND NOT EXISTS(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=event_reminders.telegram_id)`).bind(Number(fresh.active) === 1 && eventAt > now ? 'pending' : 'expired',now,item.id,claimToken).run();
        continue;
      }
      const date = formatEventTimeForUser(eventAt, fresh.user_timezone);
      const cleanTitle=stripMinecraftFormatting(fresh.title||'').trim()||'Ивент';
      const placeSource=stripMinecraftFormatting(fresh.territory_name||'').trim()||stripMinecraftFormatting(fresh.place||'').trim();
      const cleanPlace=/^(не указано|место не указано)$/i.test(placeSource)?'':placeSource;
      const rawCoords=stripMinecraftFormatting(fresh.coords||'').trim();
      const cleanCoords=rawCoords?formatTerritoryCoords(rawCoords):'Координаты не указаны';
      const cleanDescription=stripMinecraftFormatting(String(fresh.description||'')).trim().slice(0,2000);
      let text = `🔔 <b>Напоминание об ивенте</b>\n\n<b>${escapeHtml(cleanTitle)}</b>\n\n📅 ${escapeHtml(date)}`;
      if (cleanPlace) text += `\n🏙 ${escapeHtml(cleanPlace)}`;
      text += `\n🧭 ${escapeHtml(cleanCoords)}`;
      if (cleanDescription) text += `\n\n${escapeHtml(cleanDescription)}`;
      try {
        const { response, data } = await telegram(env,'sendMessage',{chat_id:Number(fresh.telegram_id),text,parse_mode:'HTML',disable_web_page_preview:true});
        if (!response.ok || !data?.ok) {
          const status = Number(data?.error_code || response.status || 0);
          const retryAfter = Number(data?.parameters?.retry_after || 0);
          const attempts = Number(fresh.attempts || 0) + 1;
          const permanent = [400,401,403].includes(status) || attempts >= 8;
          const exponentialDelay = Math.min(60_000 * (2 ** Math.max(0, attempts - 1)), 30 * 60 * 1000);
          const delay = retryAfter > 0 ? Math.max(1000,retryAfter * 1000) : exponentialDelay;
          await env.DB.prepare(`UPDATE event_reminders SET status=?,attempts=?,next_attempt_at=?,claim_token=NULL,updated_at=?
            WHERE id=? AND status='sending' AND claim_token=? AND NOT EXISTS(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=event_reminders.telegram_id)`).bind(permanent?'failed':'pending',attempts,now+delay,now,item.id,claimToken).run();
          console.error(JSON.stringify({event:'event_reminder_send_rejected',reminderId:item.id,attempts,telegramStatus:status,retryAfter:retryAfter||null,code:'TELEGRAM_SEND_FAILED'}));
          continue;
        }
        await env.DB.prepare(`UPDATE event_reminders SET status='sent',sent_at=?,next_attempt_at=0,claim_token=NULL,updated_at=?
          WHERE id=? AND status='sending' AND claim_token=? AND NOT EXISTS(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=event_reminders.telegram_id)`).bind(now,now,item.id,claimToken).run();
      } catch (error) {
        const attempts = Number(fresh.attempts || 0) + 1;
        const delay = Math.min(60_000 * (2 ** Math.max(0, attempts - 1)), 30 * 60 * 1000);
        await env.DB.prepare(`UPDATE event_reminders SET status=?,attempts=?,next_attempt_at=?,claim_token=NULL,updated_at=?
          WHERE id=? AND status='sending' AND claim_token=? AND NOT EXISTS(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=event_reminders.telegram_id)`).bind(attempts>=8?'failed':'pending',attempts,now+delay,now,item.id,claimToken).run();
        console.error(JSON.stringify({event:'event_reminder_send_failed',reminderId:item.id,attempts,code:'TELEGRAM_SEND_FAILED',message:String(error?.message||error).slice(0,180)}));
      }
    }
    return { processed: (due.results || []).length };
  }

  return { purgeExpiredEvents, saveEventReminder, deliverEventReminders };
}
