export function createTerritoryAdministrationService({
  requireUser,
  requireMainInspector,
  ensureWorldTables,
  ensureManagerChangeTables,
  ensureApprovalSessionsTable,
  isTerritoryManager,
  getTerritoryManagerRows,
  applyManagerChange,
  notifyTerritoryManagers,
  telegram,
  escapeHtml,
  formatTelegramNickname,
  normalizeUsername,
  json,
  hideRecruitmentIfContactLost,
  ensureFirstCityMarker,
  evaluateAchievementsForTerritory,
} = {}) {
async function promoteResident(request, env) {
  const auth=await requireUser(request,env); if(auth.error)return auth.error; await ensureWorldTables(env); let body; try{body=await request.json()}catch{return json({ok:false,error:'Invalid JSON'},400)}
  const territoryId=String(body?.territoryId||'').trim(),targetId=Number(body?.telegramId); if(!territoryId||!Number.isSafeInteger(targetId)||targetId<=0)return json({ok:false,error:'territoryId и telegramId обязательны'},400);
  const accountLocks=await env.DB.prepare(`SELECT telegram_id FROM account_deletion_locks WHERE telegram_id IN (?,?)`).bind(Number(auth.user.id),targetId).all();
  if((accountLocks.results||[]).length)return json({ok:false,error:'Один из аккаунтов находится в процессе удаления'},409);
  if(!(await isTerritoryManager(env,territoryId,auth.user.id)))return json({ok:false,error:'Недостаточно прав'},403);
  if(String(targetId)===String(auth.user.id))return json({ok:false,error:'Нельзя повысить себя'},400);
  const member=await env.DB.prepare(`SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=?`).bind(territoryId,targetId).first(); if(!member)return json({ok:false,error:'Житель не найден'},404);
  const managers=await getTerritoryManagerRows(env,territoryId); const voterCount=Math.max(0,managers.length-1);
  if(voterCount===0){
    try{
      const applied=await applyManagerChange(env,{territoryId,targetId,action:'promote',initiatorId:Number(auth.user.id)});
      if(!applied)return json({ok:false,error:'Не удалось изменить роль. Обновите данные и повторите действие.'},409);
      return json({ok:true,immediate:true});
    }catch(error){if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Один из аккаунтов находится в процессе удаления'},409);throw error;}
  }
  await ensureManagerChangeTables(env);
  const pending=await env.DB.prepare(`SELECT id FROM manager_change_requests WHERE territory_id=? AND target_telegram_id=? AND action='promote' AND status IN ('pending','finalizing') AND expires_at>? LIMIT 1`).bind(territoryId,targetId,Date.now()).first(); if(pending)return json({ok:false,error:'Запрос уже находится на голосовании'},409);
  const id=crypto.randomUUID(),now=Date.now(),expires=now+24*60*60*1000,required=Math.floor(managers.length/2); try{await env.DB.prepare(`INSERT INTO manager_change_requests(id,territory_id,target_telegram_id,initiator_telegram_id,action,required_votes,voter_count,status,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(id,territoryId,targetId,Number(auth.user.id),'promote',required,voterCount,'pending',now,expires).run();}catch(error){if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Один из аккаунтов находится в процессе удаления'},409);throw error;}
  const city=await env.DB.prepare('SELECT name FROM territories WHERE id=?').bind(territoryId).first(); const target=await env.DB.prepare('SELECT mc_nickname FROM users WHERE telegram_id=?').bind(targetId).first();
  await notifyTerritoryManagers(env,territoryId,`👑 <b>Голосование за нового основателя/мэра</b>\n\n🏙 <b>${escapeHtml(city?.name||'Город')}</b>\n👤 Кандидат: ${formatTelegramNickname(target?.mc_nickname||`id${targetId}`)}\n\nИнициатор: ${formatTelegramNickname(auth.user.username?normalizeUsername(auth.user.username):`id${auth.user.id}`)}\n\nОдобрить повышение?`,auth.user.id,{reply_markup:{inline_keyboard:[[{text:'✅ Одобрить',callback_data:`manager_vote:yes:${id}`},{text:'❌ Отклонить',callback_data:`manager_vote:no:${id}`}]]}});
  try{await telegram(env,'sendMessage',{chat_id:targetId,text:`⏳ Вам предложено стать основателем/мэром города «${escapeHtml(city?.name||'Город')}». Решение будет принято после голосования действующих основателей/мэров.`,parse_mode:'HTML'})}catch{}
  return json({ok:true,pending:true});
}

async function demoteManager(request, env) {
  const auth=await requireUser(request,env); if(auth.error)return auth.error; await ensureWorldTables(env); let body; try{body=await request.json()}catch{return json({ok:false,error:'Invalid JSON'},400)}
  const territoryId=String(body?.territoryId||'').trim(),targetId=Number(body?.telegramId); if(!territoryId||!Number.isSafeInteger(targetId)||targetId<=0)return json({ok:false,error:'territoryId и telegramId обязательны'},400);
  const accountLocks=await env.DB.prepare(`SELECT telegram_id FROM account_deletion_locks WHERE telegram_id IN (?,?)`).bind(Number(auth.user.id),targetId).all();
  if((accountLocks.results||[]).length)return json({ok:false,error:'Один из аккаунтов находится в процессе удаления'},409);
  if(!(await isTerritoryManager(env,territoryId,auth.user.id)))return json({ok:false,error:'Недостаточно прав'},403);
  const territory=await env.DB.prepare(`SELECT owner_telegram_id,name FROM territories WHERE id=? AND status='approved'`).bind(territoryId).first(); if(!territory)return json({ok:false,error:'City not found'},404);
  if(!(await isTerritoryManager(env,territoryId,targetId)))return json({ok:false,error:'Основатель/мэр не найден'},404);
  const managers=await getTerritoryManagerRows(env,territoryId);
  if(managers.length<=1)return json({ok:false,error:'В городе должен быть как минимум ещё один основатель/мэр'},400);
  const excludedVoters=Number(auth.user.id)===targetId?1:2; const voterCount=Math.max(0,managers.length-excludedVoters);
  if(voterCount===0){
    try{
      const applied=await applyManagerChange(env,{territoryId,targetId,action:'demote',initiatorId:Number(auth.user.id)});
      if(!applied)return json({ok:false,error:'Не удалось изменить роль. Обновите данные и повторите действие.'},409);
      return json({ok:true,immediate:true});
    }catch(error){if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Один из аккаунтов находится в процессе удаления'},409);throw error;}
  }
  await ensureManagerChangeTables(env); const pending=await env.DB.prepare(`SELECT id FROM manager_change_requests WHERE territory_id=? AND target_telegram_id=? AND action='demote' AND status IN ('pending','finalizing') AND expires_at>? LIMIT 1`).bind(territoryId,targetId,Date.now()).first(); if(pending)return json({ok:false,error:'Запрос уже находится на голосовании'},409);
  const id=crypto.randomUUID(),now=Date.now(),expires=now+24*60*60*1000,required=Math.floor(managers.length/2); try{await env.DB.prepare(`INSERT INTO manager_change_requests(id,territory_id,target_telegram_id,initiator_telegram_id,action,required_votes,voter_count,status,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(id,territoryId,targetId,Number(auth.user.id),'demote',required,voterCount,'pending',now,expires).run();}catch(error){if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Один из аккаунтов находится в процессе удаления'},409);throw error;}
  const target=await env.DB.prepare('SELECT mc_nickname FROM users WHERE telegram_id=?').bind(targetId).first();
  const initiator=await env.DB.prepare('SELECT mc_nickname,telegram_username FROM users WHERE telegram_id=?').bind(Number(auth.user.id)).first();
  const initiatorName=String(initiator?.mc_nickname||'').trim() || String(initiator?.telegram_username||'').replace(/^@+/,'').trim() || `id${auth.user.id}`;
  await notifyTerritoryManagers(env,territoryId,`⚖️ <b>Голосование за понижение основателя/мэра</b>\n\n🏙 <b>${escapeHtml(territory.name)}</b>\n👤 Кандидат на понижение: ${formatTelegramNickname(target?.mc_nickname||`id${targetId}`)}\n\nИнициатор: ${formatTelegramNickname(initiatorName)}\n\nОдобрить понижение?`,auth.user.id,{reply_markup:{inline_keyboard:[[{text:'✅ Одобрить',callback_data:`manager_vote:yes:${id}`},{text:'❌ Отклонить',callback_data:`manager_vote:no:${id}`}]]}});
  try{await telegram(env,'sendMessage',{chat_id:targetId,text:`⏳ В отношении вас запущено голосование о понижении в городе «${escapeHtml(territory.name)}».`,parse_mode:'HTML'})}catch{}
  return json({ok:true,pending:true});
}

async function updateTerritoryOwner(request, env) {
  const auth=await requireMainInspector(request,env); if(auth.error)return auth.error;
  await ensureWorldTables(env);
  let body; try{body=await request.json()}catch{return json({ok:false,error:'Invalid JSON'},400)}
  const territoryId=String(body?.territoryId||'').trim();
  const targetId=Number(body?.telegramId);
  if(!territoryId||!Number.isSafeInteger(targetId)||targetId<=0)return json({ok:false,error:'territoryId и Telegram ID обязательны'},400);
  const territory=await env.DB.prepare(`SELECT id,name,owner_telegram_id,is_government FROM territories WHERE id=? AND status='approved'`).bind(territoryId).first();
  if(!territory)return json({ok:false,error:'City not found'},404);
  if(Number(territory.is_government||0)===1)return json({ok:false,error:'У государственной территории нет основателя/мэра'},400);
  const target=await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname,status FROM users WHERE telegram_id=? LIMIT 1`).bind(targetId).first();
  if(!target||target.status!=='verified')return json({ok:false,error:'Подтверждённый пользователь с таким Telegram ID не найден'},404);
  if(!String(target.mc_nickname||'').trim())return json({ok:false,error:'У пользователя не указан Minecraft-никнейм'},409);
  const oldOwner=Number(territory.owner_telegram_id||0);
  if(oldOwner===targetId)return json({ok:true,changed:false,owner:{telegram_id:targetId,telegram_username:target.telegram_username||null,mc_nickname:target.mc_nickname||null}});

  const expectedOwner=territory.owner_telegram_id??null;
  const now=Date.now();
  const statements=[
    env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,owner_telegram_username=?,owner_input=?
      WHERE id=? AND status='approved' AND owner_telegram_id IS ?
        AND EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='verified'
          AND trim(COALESCE(mc_nickname,''))=? AND trim(COALESCE(mc_nickname,''))<>'')`)
      .bind(targetId,target.telegram_username||null,target.mc_nickname,territoryId,expectedOwner,targetId,String(target.mc_nickname||'').trim()),
  ];
  if(oldOwner){
    statements.push(env.DB.prepare(`INSERT OR IGNORE INTO city_memberships(telegram_id,territory_id,joined_at)
      SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
      .bind(oldOwner,territoryId,now,territoryId,targetId));
    statements.push(env.DB.prepare(`DELETE FROM territory_managers WHERE telegram_id=? AND territory_id=?
      AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
      .bind(oldOwner,territoryId,territoryId,targetId));
  }
  statements.push(
    env.DB.prepare(`DELETE FROM city_memberships WHERE telegram_id=? AND territory_id=?
      AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
      .bind(targetId,territoryId,territoryId,targetId),
    env.DB.prepare(`DELETE FROM territory_managers WHERE telegram_id=? AND territory_id=?
      AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
      .bind(targetId,territoryId,territoryId,targetId),
  );
  await env.DB.batch(statements);
  const fresh=await env.DB.prepare(`SELECT owner_telegram_id FROM territories WHERE id=? AND status='approved'`).bind(territoryId).first();
  if(Number(fresh?.owner_telegram_id||0)!==targetId)return json({ok:false,error:'Владелец территории уже был изменён. Обновите данные и повторите действие.'},409);

  if(oldOwner) await hideRecruitmentIfContactLost(env,territoryId,oldOwner).catch(error=>console.error('Recruitment cleanup after owner replacement:',error));
  try { await ensureFirstCityMarker(env, territoryId); }
  catch (error) { console.error(JSON.stringify({ event: 'owner_assigned_marker_init_failed', territoryId: String(territoryId).slice(0, 80), code: 'OWNER_MARKER_INIT_FAILED' })); }
  try{await telegram(env,'sendMessage',{chat_id:targetId,text:`👑 Вы назначены основателем/мэром города «${escapeHtml(territory.name)}» главным инспектором.`,parse_mode:'HTML'})}catch{}
  if(oldOwner){try{await telegram(env,'sendMessage',{chat_id:oldOwner,text:`ℹ️ В городе «${escapeHtml(territory.name)}» изменён основной основатель/мэр. Вы остались жителем города.`,parse_mode:'HTML'})}catch{}}
  await evaluateAchievementsForTerritory(env, territoryId).catch(error=>console.error('Achievement evaluation after main inspector assigned founder:',error));
  return json({ok:true,owner:{telegram_id:targetId,telegram_username:target.telegram_username||null,mc_nickname:target.mc_nickname||null}});
}

async function updateTerritoryManager(request, env) {
  const auth=await requireMainInspector(request,env); if(auth.error)return auth.error;
  await ensureWorldTables(env);
  let body; try{body=await request.json()}catch{return json({ok:false,error:'Invalid JSON'},400)}
  const territoryId=String(body?.territoryId||'').trim(),currentTelegramId=Number(body?.currentTelegramId);
  const wanted=normalizeUsername(body?.username||'').replace(/^@/,'');
  if(!territoryId||!Number.isSafeInteger(currentTelegramId)||currentTelegramId<=0)return json({ok:false,error:'territoryId и currentTelegramId обязательны'},400);
  const territory=await env.DB.prepare(`SELECT id,name,owner_telegram_id,is_government FROM territories WHERE id=? AND status='approved'`).bind(territoryId).first();
  if(!territory)return json({ok:false,error:'City not found'},404);
  if(Number(territory.is_government||0)===1)return json({ok:false,error:'У государственной территории нет основателей/мэров'},400);
  const managers=await getTerritoryManagerRows(env,territoryId),currentManager=managers.find(m=>Number(m.telegram_id)===currentTelegramId);
  if(!currentManager)return json({ok:false,error:'Основатель/мэр не найден'},404);
  const oldUsername=normalizeUsername(currentManager.telegram_username||'');
  if(wanted.toLowerCase()===oldUsername.toLowerCase())return json({ok:true,changed:false,managers});
  const ownerId=Number(territory.owner_telegram_id||0),now=Date.now();
  let target=null;

  if(!wanted){
    if(ownerId===currentTelegramId){
      const next=managers.find(m=>Number(m.telegram_id)!==currentTelegramId);
      if(next){
        const nextUser=await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>''`).bind(Number(next.telegram_id)).first();
        if(!nextUser)return json({ok:false,error:'Не удалось найти следующего подтверждённого основателя/мэра'},404);
        await env.DB.batch([
          env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,owner_telegram_username=?,owner_input=? WHERE id=? AND status='approved' AND owner_telegram_id=? AND EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'') AND EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?) AND EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'')`).bind(Number(next.telegram_id),nextUser.telegram_username||null,nextUser.mc_nickname,territoryId,currentTelegramId,territoryId,Number(next.telegram_id),Number(next.telegram_id)),
          env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=? AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`).bind(territoryId,Number(next.telegram_id),territoryId,Number(next.telegram_id)),
          env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=? AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`).bind(territoryId,currentTelegramId,territoryId,Number(next.telegram_id)),
          env.DB.prepare(`INSERT OR IGNORE INTO city_memberships(telegram_id,territory_id,joined_at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`).bind(currentTelegramId,territoryId,now,territoryId,Number(next.telegram_id)),
        ]);
        const fresh=await env.DB.prepare(`SELECT owner_telegram_id FROM territories WHERE id=?`).bind(territoryId).first();
        if(Number(fresh?.owner_telegram_id||0)!==Number(next.telegram_id))return json({ok:false,error:'Состав управляющих уже изменился. Обновите данные и повторите действие.'},409);
      }else{
        await env.DB.batch([
          env.DB.prepare(`UPDATE territories SET owner_telegram_id=NULL,owner_telegram_username=NULL WHERE id=? AND status='approved' AND owner_telegram_id=?`).bind(territoryId,currentTelegramId),
          env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=? AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id IS NULL)`).bind(territoryId,currentTelegramId,territoryId),
          env.DB.prepare(`INSERT OR IGNORE INTO city_memberships(telegram_id,territory_id,joined_at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id IS NULL)`).bind(currentTelegramId,territoryId,now,territoryId),
        ]);
        const fresh=await env.DB.prepare(`SELECT owner_telegram_id FROM territories WHERE id=?`).bind(territoryId).first();
        if(fresh?.owner_telegram_id!==null)return json({ok:false,error:'Состав управляющих уже изменился. Обновите данные и повторите действие.'},409);
      }
    }else{
      await env.DB.batch([
        env.DB.prepare(`INSERT OR IGNORE INTO city_memberships(telegram_id,territory_id,joined_at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?)`).bind(currentTelegramId,territoryId,now,territoryId,currentTelegramId),
        env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=? AND EXISTS(SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=?)`).bind(territoryId,currentTelegramId,territoryId,currentTelegramId),
      ]);
      const [m,member]=await Promise.all([
        env.DB.prepare(`SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?`).bind(territoryId,currentTelegramId).first(),
        env.DB.prepare(`SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=?`).bind(territoryId,currentTelegramId).first(),
      ]);
      if(m||!member)return json({ok:false,error:'Состав управляющих уже изменился. Обновите данные и повторите действие.'},409);
    }
  }else{
    target=await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname FROM users WHERE status='verified' AND lower(replace(telegram_username,'@',''))=lower(?) LIMIT 1`).bind(wanted).first();
    if(!target)return json({ok:false,error:'Подтверждённый пользователь с таким Telegram username не найден'},404);
    if(Number(target.telegram_id)===currentTelegramId)return json({ok:true,changed:false,managers});
    if(managers.some(m=>Number(m.telegram_id)===Number(target.telegram_id)))return json({ok:false,error:'Этот пользователь уже является основателем/мэром'},409);
    if(ownerId===currentTelegramId){
      await env.DB.batch([
        env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,owner_telegram_username=?,owner_input=? WHERE id=? AND status='approved' AND owner_telegram_id=?`).bind(Number(target.telegram_id),target.telegram_username||wanted,target.mc_nickname||'',territoryId,currentTelegramId,Number(target.telegram_id)),
        env.DB.prepare(`DELETE FROM city_memberships WHERE territory_id=? AND telegram_id=? AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`).bind(territoryId,Number(target.telegram_id),territoryId,Number(target.telegram_id)),
        env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=? AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`).bind(territoryId,Number(target.telegram_id),territoryId,Number(target.telegram_id)),
        env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=? AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`).bind(territoryId,currentTelegramId,territoryId,Number(target.telegram_id)),
        env.DB.prepare(`INSERT OR IGNORE INTO city_memberships(telegram_id,territory_id,joined_at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`).bind(currentTelegramId,territoryId,now,territoryId,Number(target.telegram_id)),
      ]);
      const fresh=await env.DB.prepare(`SELECT owner_telegram_id FROM territories WHERE id=?`).bind(territoryId).first();
      if(Number(fresh?.owner_telegram_id||0)!==Number(target.telegram_id))return json({ok:false,error:'Состав управляющих уже изменился. Обновите данные и повторите действие.'},409);
    }else{
      await env.DB.batch([
        env.DB.prepare(`INSERT OR IGNORE INTO city_memberships(telegram_id,territory_id,joined_at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?)`).bind(currentTelegramId,territoryId,now,territoryId,currentTelegramId),
        env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=? AND EXISTS(SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=?)`).bind(territoryId,currentTelegramId,territoryId,currentTelegramId),
        env.DB.prepare(`DELETE FROM city_memberships WHERE territory_id=? AND telegram_id=?`).bind(territoryId,Number(target.telegram_id)),
        env.DB.prepare(`INSERT OR IGNORE INTO territory_managers(territory_id,telegram_id,granted_by,granted_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'')`).bind(territoryId,Number(target.telegram_id),Number(auth.user.id),now,Number(target.telegram_id)),
      ]);
      const [m,member]=await Promise.all([
        env.DB.prepare(`SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?`).bind(territoryId,Number(target.telegram_id)).first(),
        env.DB.prepare(`SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=?`).bind(territoryId,currentTelegramId).first(),
      ]);
      if(!m||!member)return json({ok:false,error:'Состав управляющих уже изменился. Обновите данные и повторите действие.'},409);
    }
  }

  await hideRecruitmentIfContactLost(env,territoryId,currentTelegramId,oldUsername).catch(error=>console.error('Recruitment cleanup after manager replacement:',territoryId,error));
  if(target){try{await telegram(env,'sendMessage',{chat_id:Number(target.telegram_id),text:`👑 Вы назначены основателем/мэром города «${escapeHtml(territory.name)}» главным инспектором.`,parse_mode:'HTML'})}catch{}}
  try{await telegram(env,'sendMessage',{chat_id:currentTelegramId,text:`ℹ️ В городе «${escapeHtml(territory.name)}» вы больше не являетесь основателем/мэром.`,parse_mode:'HTML'})}catch{}
  const freshManagers=await getTerritoryManagerRows(env,territoryId);
  await notifyTerritoryManagers(env,territoryId,`ℹ️ В городе «${escapeHtml(territory.name)}» обновлён состав основателей/мэров.`,null);
  await evaluateAchievementsForTerritory(env,territoryId).catch(error=>console.error('Achievement evaluation after founder/manager update:',error));
  return json({ok:true,changed:true,managers:freshManagers});
}

async function manageTerritoryResident(request, env) {
  const auth=await requireMainInspector(request,env); if(auth.error)return auth.error;
  await ensureWorldTables(env);
  let body; try{body=await request.json()}catch{return json({ok:false,error:'Invalid JSON'},400)}
  const territoryId=String(body?.territoryId||'').trim();
  const action=String(body?.action||'').trim();
  if(!territoryId||!['add','remove','promote','demote'].includes(action))return json({ok:false,error:'Укажите территорию и корректное действие'},400);
  const territory=await env.DB.prepare(`SELECT id,name,owner_telegram_id,owner_telegram_username,is_government FROM territories WHERE id=? AND status='approved'`).bind(territoryId).first();
  if(!territory)return json({ok:false,error:'Территория не найдена'},404);
  if(Number(territory.is_government||0)===1)return json({ok:false,error:'У государственной территории нет списка жителей'},400);

  let targetId=Number(body?.telegramId||0);
  let target=null;
  if(action==='add'){
    const identifier=String(body?.identifier||'').trim();
    if(!identifier)return json({ok:false,error:'Укажите никнейм, username или Telegram ID'},400);
    const username=normalizeUsername(identifier).replace(/^@+/,'');
    const numericId=/^\d+$/.test(identifier)?Number(identifier):0;
    target=await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname,status FROM users
      WHERE lower(trim(COALESCE(mc_nickname,'')))=lower(trim(?))
        OR (?<>'' AND lower(replace(COALESCE(telegram_username,''),'@',''))=lower(?))
        OR (? > 0 AND telegram_id=?)
      ORDER BY CASE WHEN lower(trim(COALESCE(mc_nickname,'')))=lower(trim(?)) THEN 0 ELSE 1 END
      LIMIT 1`).bind(identifier,username,username,numericId,numericId,identifier).first();
    if(!target||target.status!=='verified'||!String(target.mc_nickname||'').trim())return json({ok:false,error:'Подтверждённый пользователь с таким никнеймом, username или Telegram ID не найден'},404);
    targetId=Number(target.telegram_id);
  }
  if(!Number.isSafeInteger(targetId)||targetId<=0)return json({ok:false,error:'Некорректный Telegram ID'},400);
  const locks=await env.DB.prepare(`SELECT telegram_id FROM account_deletion_locks WHERE telegram_id IN (?,?)`).bind(Number(auth.user.id),targetId).all();
  if((locks.results||[]).length)return json({ok:false,error:'Один из аккаунтов находится в процессе удаления'},409);
  if(!target)target=await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname,status FROM users WHERE telegram_id=? LIMIT 1`).bind(targetId).first();
  if(!target||target.status!=='verified'||!String(target.mc_nickname||'').trim())return json({ok:false,error:'Подтверждённый пользователь не найден'},404);

  const managers=await getTerritoryManagerRows(env,territoryId);
  const isManager=managers.some(item=>Number(item.telegram_id)===targetId);
  const isOwner=Number(territory.owner_telegram_id||0)===targetId;
  const member=await env.DB.prepare(`SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first();
  const now=Date.now();

  if(action==='add'){
    if(isManager)return json({ok:false,error:'Пользователь уже является основателем/мэром'},409);
    if(member)return json({ok:false,error:'Пользователь уже является жителем'},409);
    const inserted=await env.DB.prepare(`INSERT OR IGNORE INTO city_memberships(telegram_id,territory_id,joined_at)
      SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'')
        AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
        AND EXISTS(SELECT 1 FROM territories WHERE id=? AND status='approved' AND is_government=0)`).bind(targetId,territoryId,now,targetId,targetId,territoryId).run();
    if(!inserted.meta?.changes)return json({ok:false,error:'Не удалось добавить жителя. Обновите список и повторите действие.'},409);
  } else if(action==='promote'){
    const ownerMissing=!Number(territory.owner_telegram_id||0);
    if(isManager){
      if(ownerMissing){
        await env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,owner_telegram_username=?,owner_input=?
          WHERE id=? AND status='approved' AND is_government=0 AND COALESCE(owner_telegram_id,0)=0
            AND EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?)
            AND EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'')
            AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)`)
          .bind(targetId,target.telegram_username||null,target.mc_nickname,territoryId,territoryId,targetId,targetId,targetId).run();
        const repaired=await env.DB.prepare(`SELECT owner_telegram_id FROM territories WHERE id=?`).bind(territoryId).first();
        if(Number(repaired?.owner_telegram_id||0)===targetId){
          if(typeof ensureFirstCityMarker==='function'){
            try{await ensureFirstCityMarker(env,territoryId)}catch(error){console.error('First city marker repair after main-inspector owner recovery:',territoryId,error)}
          }
          return json({ok:true,unchanged:true,ownerAssigned:true});
        }
        if(!Number(repaired?.owner_telegram_id||0))return json({ok:false,error:'Не удалось назначить фактического основателя/мэра. Повторите действие.'},409);
      }
      return json({ok:true,unchanged:true});
    }
    if(!member)return json({ok:false,error:'Житель не найден в этой территории'},404);
    const promotionStatements=[
      env.DB.prepare(`INSERT OR IGNORE INTO territory_managers(territory_id,telegram_id,granted_by,granted_at)
        SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=?)
          AND EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'')
          AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
          AND EXISTS(SELECT 1 FROM territories WHERE id=? AND status='approved' AND is_government=0)`)
        .bind(territoryId,targetId,Number(auth.user.id),now,territoryId,targetId,targetId,targetId,territoryId),
    ];
    if(ownerMissing)promotionStatements.push(
      env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,owner_telegram_username=?,owner_input=?
        WHERE id=? AND status='approved' AND is_government=0 AND COALESCE(owner_telegram_id,0)=0
          AND EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?)
          AND EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'')
          AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)`)
        .bind(targetId,target.telegram_username||null,target.mc_nickname,territoryId,territoryId,targetId,targetId,targetId)
    );
    promotionStatements.push(
      env.DB.prepare(`DELETE FROM city_memberships WHERE territory_id=? AND telegram_id=?
        AND EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?)
        AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
          AND EXISTS(SELECT 1 FROM territories WHERE id=? AND status='approved' AND COALESCE(owner_telegram_id,0)<>0)`)
        .bind(territoryId,targetId,territoryId,targetId,targetId,territoryId)
    );
    await env.DB.batch(promotionStatements);
    const [fresh,freshMember,freshTerritory]=await Promise.all([
      env.DB.prepare(`SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first(),
      env.DB.prepare(`SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first(),
      env.DB.prepare(`SELECT owner_telegram_id FROM territories WHERE id=?`).bind(territoryId).first(),
    ]);
    if(!fresh||freshMember||!Number(freshTerritory?.owner_telegram_id||0)){
      if(ownerMissing&&!Number(freshTerritory?.owner_telegram_id||0)){
        await env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=? AND NOT EXISTS(SELECT 1 FROM territories WHERE id=? AND COALESCE(owner_telegram_id,0)<>0)`).bind(territoryId,targetId,territoryId).run();
      }
      return json({ok:false,error:'Не удалось повысить жителя и назначить основателя/мэра. Обновите список и повторите действие.'},409);
    }
    if(ownerMissing&&Number(freshTerritory.owner_telegram_id)===targetId&&typeof ensureFirstCityMarker==='function'){
      try{await ensureFirstCityMarker(env,territoryId)}catch(error){console.error('First city marker assignment after first main-inspector promotion:',territoryId,error)}
    }
  } else if(action==='demote'){
    if(!isManager)return json({ok:false,error:'Основатель/мэр не найден'},404);
    if(isOwner){
      const next=managers.find(item=>Number(item.telegram_id)!==targetId);
      if(next){
        const nextUser=await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>''`).bind(Number(next.telegram_id)).first();
        if(!nextUser)return json({ok:false,error:'Не удалось найти следующего основателя/мэра'},404);
        await env.DB.batch([
          env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,owner_telegram_username=?,owner_input=? WHERE id=? AND owner_telegram_id=?`).bind(Number(next.telegram_id),nextUser.telegram_username||null,nextUser.mc_nickname,territoryId,targetId),
          env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id IN (?,?)`).bind(territoryId,targetId,Number(next.telegram_id)),
        ]);
      } else {
        await env.DB.prepare(`UPDATE territories SET owner_telegram_id=NULL,owner_telegram_username=NULL,owner_input=NULL WHERE id=? AND owner_telegram_id=?`).bind(territoryId,targetId).run();
        await env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=?`).bind(territoryId,targetId).run();
      }
    } else {
      await env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=?`).bind(territoryId,targetId).run();
    }
    await env.DB.prepare(`INSERT OR IGNORE INTO city_memberships(telegram_id,territory_id,joined_at) VALUES(?,?,?)`).bind(targetId,territoryId,now).run();
    await hideRecruitmentIfContactLost(env,territoryId,targetId);
  } else if(action==='remove'){
    if(isManager){
      if(isOwner){
        const next=managers.find(item=>Number(item.telegram_id)!==targetId);
        if(next){
          const nextUser=await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>''`).bind(Number(next.telegram_id)).first();
          if(!nextUser)return json({ok:false,error:'Не удалось найти следующего основателя/мэра'},404);
          await env.DB.batch([
            env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,owner_telegram_username=?,owner_input=? WHERE id=? AND owner_telegram_id=?`).bind(Number(next.telegram_id),nextUser.telegram_username||null,nextUser.mc_nickname,territoryId,targetId),
            env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id IN (?,?)`).bind(territoryId,targetId,Number(next.telegram_id)),
          ]);
        } else {
          await env.DB.prepare(`UPDATE territories SET owner_telegram_id=NULL,owner_telegram_username=NULL,owner_input=NULL WHERE id=? AND owner_telegram_id=?`).bind(territoryId,targetId).run();
          await env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=?`).bind(territoryId,targetId).run();
        }
      } else {
        await env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=?`).bind(territoryId,targetId).run();
      }
      await hideRecruitmentIfContactLost(env,territoryId,targetId);
      await env.DB.prepare(`DELETE FROM city_memberships WHERE territory_id=? AND telegram_id=?`).bind(territoryId,targetId).run();
    } else {
      const removed=await env.DB.prepare(`DELETE FROM city_memberships WHERE territory_id=? AND telegram_id=?`).bind(territoryId,targetId).run();
      if(!removed.meta?.changes)return json({ok:false,error:'Житель не найден в этой территории'},404);
    }
  }

  await evaluateAchievementsForTerritory(env,territoryId).catch(error=>console.error('Achievement evaluation after main inspector membership change:',error));
  return json({ok:true,action,telegramId:targetId});
}

async function deleteTerritory(request, env) {
  const auth=await requireMainInspector(request,env);
  if(auth.error)return auth.error;
  let body={};
  try{body=await request.json()}catch{}
  const territoryId=String(body?.territoryId||'').trim();
  if(!territoryId)return json({ok:false,error:'territoryId is required'},400);

  await ensureWorldTables(env);
  await ensureApprovalSessionsTable(env);
  const deleted=await env.DB.batch([
    env.DB.prepare(`DELETE FROM manager_change_votes WHERE request_id IN
      (SELECT id FROM manager_change_requests WHERE territory_id=?)`).bind(territoryId),
    env.DB.prepare(`DELETE FROM manager_change_requests WHERE territory_id=?`).bind(territoryId),
    env.DB.prepare(`DELETE FROM territory_approval_sessions WHERE territory_id=?`).bind(territoryId),
    env.DB.prepare(`DELETE FROM city_memberships WHERE territory_id=?`).bind(territoryId),
    env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=?`).bind(territoryId),
    env.DB.prepare(`UPDATE city_invites SET status='cancelled',responded_at=?,notification_claimed_at=NULL
      WHERE territory_id=? AND status='pending'`).bind(Date.now(),territoryId),
    env.DB.prepare(`DELETE FROM comment_replies WHERE comment_id IN (SELECT id FROM comments WHERE territory_id=?)`).bind(territoryId),
    env.DB.prepare(`DELETE FROM comments WHERE territory_id=?`).bind(territoryId),
    env.DB.prepare(`DELETE FROM ratings WHERE territory_id=?`).bind(territoryId),
    env.DB.prepare(`DELETE FROM inspector_ratings WHERE territory_id=?`).bind(territoryId),
    env.DB.prepare(`DELETE FROM screenshots WHERE territory_id=?`).bind(territoryId),
    env.DB.prepare(`DELETE FROM achievement_awards WHERE territory_id=?`).bind(territoryId),
    env.DB.prepare(`DELETE FROM city_items WHERE territory_id=?`).bind(territoryId),
    env.DB.prepare(`DELETE FROM city_customization WHERE territory_id=?`).bind(territoryId),
    env.DB.prepare(`DELETE FROM territories WHERE id=?`).bind(territoryId),
  ]);
  if(!deleted[deleted.length-1]?.meta?.changes)return json({ok:false,error:'City not found'},404);
  return json({ok:true});
}

  return {
    deleteTerritory,
    promoteResident,
    demoteManager,
    updateTerritoryOwner,
    updateTerritoryManager,
    manageTerritoryResident,
  };
}
