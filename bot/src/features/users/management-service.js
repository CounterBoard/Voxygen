export function createUserManagementService({
  requireMainInspector,
  ensureWorldTables,
  ensureUserDirectoryTable,
  json,
  normalizeUsername,
  telegram,
  syncGeyserSkinForUser,
  skinUrlFromTexture,
  repairOrphanedTerritoryOwnersForUser,
  rekeyManagedUserId,
  hideRecruitmentIfContactLost,
  removeManagedUserRelations,
} = {}) {
async function getTelegramUsernameById(env, telegramId) {
  const tid=Number(telegramId||0);
  if(!Number.isSafeInteger(tid)||tid<=0) return null;
  try {
    const tg=await telegram(env,'getChat',{chat_id:tid});
    if(tg?.response?.ok && tg?.data?.ok){
      const username=normalizeUsername(tg.data.result?.username||'');
      if(username) return username.replace(/^@/,'');
    }
  } catch(error) {
    console.error('Telegram username lookup by ID error:',tid,error);
  }
  return null;
}

async function syncUserDirectory(env) {
  await ensureWorldTables(env);
  await ensureUserDirectoryTable(env);
  const users = await env.DB.prepare(`
    SELECT u.telegram_id, u.telegram_username, u.mc_nickname
    FROM users u
    WHERE u.status='verified'
      AND NOT EXISTS(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=u.telegram_id)
    ORDER BY u.created_at ASC
  `).all();
  for (const u of users.results || []) {
    const existing = await env.DB.prepare(`SELECT id,auto_linked FROM user_directory WHERE telegram_id=? LIMIT 1`).bind(Number(u.telegram_id)).first();
    if (existing) {
      if (Number(existing.auto_linked) === 1) {
        await env.DB.prepare(`UPDATE user_directory SET telegram_username=?,mc_nickname=?,hidden=0,updated_at=? WHERE id=?`).bind(u.telegram_username || null,u.mc_nickname || '',Date.now(),existing.id).run();
      } else {
        await env.DB.prepare(`UPDATE user_directory SET telegram_username=?,hidden=0,updated_at=? WHERE id=?`).bind(u.telegram_username || null,Date.now(),existing.id).run();
      }
    } else {
      await env.DB.prepare(`INSERT INTO user_directory (id,telegram_id,telegram_username,mc_nickname,auto_linked,created_at,updated_at) VALUES (?,?,?,?,1,?,?)`).bind(crypto.randomUUID(),Number(u.telegram_id),u.telegram_username||null,u.mc_nickname||'',Date.now(),Date.now()).run();
    }
  }
}

async function listManagedUsers(request, env) {
  const auth = await requireMainInspector(request, env);
  if (auth.error) return auth.error;
  try{
    const verified=await env.DB.prepare(`SELECT telegram_id,mc_nickname FROM users WHERE status='verified' AND mc_nickname IS NOT NULL AND trim(mc_nickname)<>''`).all();
    for(const u of verified.results||[]) await repairOrphanedTerritoryOwnersForUser(env,Number(u.telegram_id),u.mc_nickname);
  }catch(error){console.error('Orphaned territory repair in managed users list failed:',error)}
  await syncUserDirectory(env);
  await purgeLegacyRemovedUsers(env);
  const verifiedRows = await env.DB.prepare(`
    SELECT id, telegram_id, telegram_username, mc_nickname, created_at, updated_at
    FROM user_directory
    WHERE hidden=0
    ORDER BY lower(mc_nickname) ASC, created_at ASC
  `).all();
  const preRows = await env.DB.prepare(`
    SELECT id, NULL AS telegram_id, telegram_username, mc_nickname, created_at, updated_at
    FROM pre_registered_users
    WHERE hidden=0
  `).all();
  const merged=[...(verifiedRows.results||[]),...(preRows.results||[]).map(x=>({...x,pre_registered:true}))];
  merged.sort((a,b)=>String(a.mc_nickname||'').localeCompare(String(b.mc_nickname||''),'ru'));
  return json({ ok:true, users:merged });
}

async function addManagedUser(request, env) {
  const auth = await requireMainInspector(request, env);
  if (auth.error) return auth.error;
  await ensureWorldTables(env);
  let body; try { body=await request.json(); } catch { return json({ok:false,error:'Invalid JSON'},400); }
  const nickname=String(body?.mcNickname||'').trim();
  const telegramId=Number(body?.telegramId);
  if(!nickname||!Number.isSafeInteger(telegramId)||telegramId<=0)return json({ok:false,error:'Укажите Minecraft никнейм и корректный Telegram ID'},400);

  const deletionLock=await env.DB.prepare(`SELECT 1 AS locked FROM account_deletion_locks WHERE telegram_id=? LIMIT 1`).bind(telegramId).first();
  if(deletionLock)return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);
  const duplicateNickname=await env.DB.prepare(`SELECT telegram_id FROM users WHERE lower(trim(mc_nickname))=lower(trim(?)) AND telegram_id<>? AND status<>'removed' LIMIT 1`).bind(nickname,telegramId).first();
  if(duplicateNickname)return json({ok:false,error:'Этот Minecraft никнейм уже привязан к другому аккаунту'},409);
  const existingUser=await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname,status,xuid,skin_texture_id FROM users WHERE telegram_id=? LIMIT 1`).bind(telegramId).first();
  const resolvedUsername=await getTelegramUsernameById(env,telegramId);
  const username=resolvedUsername||normalizeUsername(existingUser?.telegram_username||'')||null;

  let skin=null;
  try{ skin=await syncGeyserSkinForUser(env,telegramId,nickname,existingUser?.xuid||null,existingUser?.skin_texture_id||null,true); }catch(error){ console.error('Geyser skin sync after addManagedUser:',error); }
  const xuid=skin?.xuid||existingUser?.xuid||null, textureId=skin?.skin_texture_id||existingUser?.skin_texture_id||null;

  const existing=await env.DB.prepare(`SELECT id FROM user_directory WHERE telegram_id=? LIMIT 1`).bind(telegramId).first();
  const directoryId=existing?.id||crypto.randomUUID(),now=Date.now();
  const statements=[existing
    ? env.DB.prepare(`UPDATE users SET telegram_username=?,mc_nickname=?,status='verified',xuid=?,skin_texture_id=? WHERE telegram_id=?`).bind(username,nickname,xuid,textureId,telegramId)
    : env.DB.prepare(`INSERT INTO users (telegram_id,telegram_username,mc_nickname,status,created_at,xuid,skin_texture_id) VALUES (?,?,?,?,?,?,?)`).bind(telegramId,username,nickname,'verified',now,xuid,textureId)];
  statements.push(existing
    ? env.DB.prepare(`UPDATE user_directory SET telegram_username=?,mc_nickname=?,auto_linked=0,hidden=0,updated_at=? WHERE id=?`).bind(username,nickname,now,directoryId)
    : env.DB.prepare(`INSERT INTO user_directory (id,telegram_id,telegram_username,mc_nickname,auto_linked,hidden,created_at,updated_at) VALUES (?,?,?,?,0,0,?,?)`).bind(directoryId,telegramId,username,nickname,now,now));
  statements.push(env.DB.prepare(`DELETE FROM pre_registered_users WHERE (telegram_username IS NOT NULL AND lower(telegram_username)=lower(?)) OR (mc_nickname=? AND hidden=0)`).bind(username||'',nickname));
  try{await env.DB.batch(statements)}catch(error){
    if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);
    if(/mc_nickname already claimed|UNIQUE constraint failed: users\.mc_nickname/i.test(String(error?.message||error)))return json({ok:false,error:'Этот Minecraft никнейм уже привязан к другому аккаунту'},409);
    throw error;
  }
  return json({ok:true,user:{id:directoryId,telegram_id:telegramId,telegram_username:username,mc_nickname:nickname,skin_texture_id:textureId,skin_url:skinUrlFromTexture(textureId,nickname)}});
}

async function reopenNicknameRegistration(request, env) {
  const auth = await requireMainInspector(request, env);
  if (auth.error) return auth.error;
  await ensureWorldTables(env);
  await ensureUserDirectoryTable(env);
  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }

  const telegramId = Number(body?.telegramId);
  if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
    return json({ ok: false, error: 'Укажите корректный Telegram ID' }, 400);
  }

  const current = await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname,status
    FROM users WHERE telegram_id=? LIMIT 1`).bind(telegramId).first();
  if (!current) return json({ ok: false, error: 'Пользователь не найден в базе' }, 404);
  if (current.status !== 'verified') {
    return json({ ok: false, error: current.status === 'rejected'
      ? 'Заявка уже отклонена. Пользователь может отправить новый никнейм самостоятельно.'
      : 'Восстановить можно только ошибочно подтверждённую заявку.' }, 409);
  }

  const configuredMainInspector = String(env.INSPECTOR_CHAT_ID || '').trim();
  const configuredMainUsername = configuredMainInspector.replace(/^@+/, '').toLowerCase();
  const targetUsername = normalizeUsername(current.telegram_username || '').replace(/^@+/, '').toLowerCase();
  const isMainInspector = String(telegramId) === configuredMainInspector || (
    !!configuredMainInspector && !/^[-]?\\d+$/.test(configuredMainInspector) &&
    !!targetUsername && targetUsername === configuredMainUsername
  );
  if (isMainInspector) return json({ ok: false, error: 'Регистрацию главного инспектора сбросить нельзя' }, 403);
  const inspector = await env.DB.prepare('SELECT telegram_id FROM inspectors WHERE telegram_id=?')
    .bind(telegramId).first();
  if (inspector) return json({ ok: false, error: 'Сначала снимите с пользователя полномочия инспектора' }, 409);

  const deletionLock = await env.DB.prepare(`SELECT 1 AS locked FROM account_deletion_locks
    WHERE telegram_id=? LIMIT 1`).bind(telegramId).first();
  if (deletionLock) return json({ ok: false, error: 'Аккаунт находится в процессе удаления' }, 409);

  // Do not revoke a verified account while it owns or manages a territory, or
  // is a resident. That would leave ownership and access relations orphaned.
  const ownership = await env.DB.prepare(`SELECT 1 FROM territories
    WHERE owner_telegram_id=? LIMIT 1`).bind(telegramId).first();
  const manager = await env.DB.prepare(`SELECT 1 FROM territory_managers
    WHERE telegram_id=? LIMIT 1`).bind(telegramId).first();
  const membership = await env.DB.prepare(`SELECT 1 FROM city_memberships
    WHERE telegram_id=? LIMIT 1`).bind(telegramId).first();
  if (ownership || manager || membership) {
    return json({ ok: false, error: 'Нельзя сбросить регистрацию: пользователь связан с управлением или членством территории. Сначала безопасно перенесите эти права.' }, 409);
  }

  const now = Date.now();
  const transition = await env.DB.batch([
    env.DB.prepare(`UPDATE users SET status='rejected'
      WHERE telegram_id=? AND status='verified'
        AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
        AND NOT EXISTS(SELECT 1 FROM territories WHERE owner_telegram_id=?)
        AND NOT EXISTS(SELECT 1 FROM territory_managers WHERE telegram_id=?)
        AND NOT EXISTS(SELECT 1 FROM city_memberships WHERE telegram_id=?)`)
      .bind(telegramId,telegramId,telegramId,telegramId,telegramId),
    env.DB.prepare(`UPDATE user_directory SET hidden=1,updated_at=?
      WHERE telegram_id=? AND EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='rejected')`)
      .bind(now,telegramId,telegramId),
  ]);
  if (!Number(transition?.[0]?.meta?.changes || 0)) {
    return json({ ok: false, error: 'Состояние аккаунта изменилось или связано с территорией. Обновите данные и повторите проверку.' }, 409);
  }

  let notificationSent = false;
  try {
    const sent = await telegram(env, 'sendMessage', {
      chat_id: telegramId,
      text: '⚠️ Инспектор восстановил возможность подать заявку на Minecraft-никнейм. Откройте профиль Voxygen и отправьте актуальный никнейм повторно.',
    });
    notificationSent = Boolean(sent?.response?.ok && sent?.data?.ok);
  } catch (error) {
    console.error('Could not notify user after nickname registration recovery:', telegramId, error);
  }

  return json({ ok: true, telegramId, status: 'rejected', notificationSent });
}

async function updateManagedUser(request, env, userDirectoryId) {
  const auth = await requireMainInspector(request, env);
  if (auth.error) return auth.error;
  await ensureWorldTables(env);
  let body; try { body=await request.json(); } catch { return json({ok:false,error:'Invalid JSON'},400); }
  const nickname=String(body?.mcNickname||'').trim();
  const requestedTelegramId=body?.telegramId===null||body?.telegramId===undefined||String(body?.telegramId).trim()===''?null:Number(body.telegramId);
  if(!nickname)return json({ok:false,error:'Укажите Minecraft никнейм'},400);
  if(requestedTelegramId!==null && (!Number.isSafeInteger(requestedTelegramId)||requestedTelegramId<=0))return json({ok:false,error:'Некорректный Telegram ID'},400);

  const pre=await env.DB.prepare(`SELECT id,telegram_username,mc_nickname,xuid,skin_texture_id FROM pre_registered_users WHERE id=? AND hidden=0 LIMIT 1`).bind(userDirectoryId).first();
  if(pre){
    if(requestedTelegramId===null)return json({ok:false,error:'Для этого пользователя укажите Telegram ID'},400);
    const duplicate=await env.DB.prepare(`SELECT id FROM user_directory WHERE telegram_id=? AND hidden=0 LIMIT 1`).bind(requestedTelegramId).first();
    if(duplicate)return json({ok:false,error:'Пользователь с таким Telegram ID уже есть в списке'},409);
    const duplicateNickname=await env.DB.prepare(`SELECT telegram_id FROM users WHERE lower(trim(mc_nickname))=lower(trim(?)) AND telegram_id<>? AND status<>'removed' LIMIT 1`).bind(nickname,requestedTelegramId).first();
    if(duplicateNickname)return json({ok:false,error:'Этот Minecraft никнейм уже привязан к другому аккаунту'},409);
    const resolvedUsername=await getTelegramUsernameById(env,requestedTelegramId);
    const username=resolvedUsername||normalizeUsername(pre.telegram_username)||null;
    const existingUser=await env.DB.prepare(`SELECT telegram_id,status FROM users WHERE telegram_id=? LIMIT 1`).bind(requestedTelegramId).first();
    if(existingUser && ['verified','pending'].includes(String(existingUser.status||''))) return json({ok:false,error:'Этот Telegram ID уже принадлежит другому активному пользователю'},409);
    const deletionLock=await env.DB.prepare(`SELECT 1 AS locked FROM account_deletion_locks WHERE telegram_id=? LIMIT 1`).bind(requestedTelegramId).first();
    if(deletionLock)return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);
    const xuid=pre.xuid||null,textureId=pre.skin_texture_id||null;
    const directoryId=crypto.randomUUID(),now=Date.now();
    const statements=[];
    if(existingUser)statements.push(env.DB.prepare(`DELETE FROM users WHERE telegram_id=?`).bind(requestedTelegramId));
    statements.push(env.DB.prepare(`INSERT INTO users (telegram_id,telegram_username,mc_nickname,status,created_at,xuid,skin_texture_id) VALUES (?,?,?,?,?,?,?)`).bind(requestedTelegramId,username,nickname,'verified',now,xuid,textureId));
    statements.push(env.DB.prepare(`INSERT INTO user_directory (id,telegram_id,telegram_username,mc_nickname,auto_linked,hidden,created_at,updated_at) VALUES (?,?,?,?,0,0,?,?)`).bind(directoryId,requestedTelegramId,username,nickname,now,now));
    statements.push(env.DB.prepare(`UPDATE pre_registered_users SET hidden=1,updated_at=? WHERE id=?`).bind(now,userDirectoryId));
    try{await env.DB.batch(statements)}catch(error){
      if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);
      if(/mc_nickname already claimed|UNIQUE constraint failed: users\.mc_nickname/i.test(String(error?.message||error)))return json({ok:false,error:'Этот Minecraft никнейм уже привязан к другому аккаунту'},409);
      throw error;
    }
    return json({ok:true,user:{id:directoryId,telegram_id:requestedTelegramId,telegram_username:username,mc_nickname:nickname,skin_texture_id:textureId,skin_url:skinUrlFromTexture(textureId,nickname)}});
  }

  const current=await env.DB.prepare(`SELECT id,telegram_id,mc_nickname AS directory_nickname FROM user_directory WHERE id=? LIMIT 1`).bind(userDirectoryId).first();
  if(!current)return json({ok:false,error:'Пользователь не найден'},404);
  const currentId=Number(current.telegram_id);
  const oldUser=await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname,xuid,skin_texture_id,status,created_at FROM users WHERE telegram_id=? LIMIT 1`).bind(currentId).first();
  if(!oldUser)return json({ok:false,error:'Пользователь с этим Telegram ID не найден в базе'},404);

  // Repair a possible half-finished transfer from v8 before applying new changes.
  try{await repairOrphanedTerritoryOwnersForUser(env,currentId,oldUser.mc_nickname||current.directory_nickname||nickname)}catch(error){console.error('Orphaned territory repair error:',error)}

  const duplicateNickname=await env.DB.prepare(`SELECT telegram_id,status FROM users WHERE lower(trim(mc_nickname))=lower(trim(?)) AND telegram_id<>? LIMIT 1`).bind(nickname,currentId).first();
  if(duplicateNickname){
    const status=String(duplicateNickname.status||'');
    if(status==='removed'){
      try{await env.DB.prepare(`DELETE FROM users WHERE telegram_id=?`).bind(Number(duplicateNickname.telegram_id)).run()}catch(error){console.error('Legacy removed nickname cleanup error:',error)}
    }else return json({ok:false,error:'Этот Minecraft никнейм уже привязан к другому Telegram аккаунту'},409);
  }

  const targetId=requestedTelegramId===null?currentId:requestedTelegramId;

  // Nickname-only edit: no Telegram lookup is required, so a temporary
  // username/API issue cannot make the save appear to do nothing.
  if(targetId===currentId){
    const deletionLock=await env.DB.prepare(`SELECT 1 AS locked FROM account_deletion_locks WHERE telegram_id=? LIMIT 1`).bind(currentId).first();
    if(deletionLock)return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);
    let nextXuid=oldUser.xuid||null,nextTexture=oldUser.skin_texture_id||null;
    // Keep the profile, directory entry and every territory owned by this stable
    // Telegram ID synchronized. Ownership is keyed by Telegram ID, never by nickname.
    const renameNow=Date.now();
    try{await env.DB.batch([
      env.DB.prepare(`UPDATE users SET mc_nickname=?,status='verified' WHERE telegram_id=?`).bind(nickname,currentId),
      env.DB.prepare(`UPDATE user_directory SET mc_nickname=?,auto_linked=0,hidden=0,updated_at=? WHERE id=?`).bind(nickname,renameNow,userDirectoryId),
      env.DB.prepare(`UPDATE territories SET owner_input=? WHERE owner_telegram_id=?`).bind(nickname,currentId),
      // The owner is stored in territories.owner_telegram_id; remove duplicate
      // manager rows for the same owner so management lists stay consistent.
      env.DB.prepare(`DELETE FROM territory_managers WHERE telegram_id=? AND territory_id IN (SELECT id FROM territories WHERE owner_telegram_id=?)`).bind(currentId,currentId)
    ])}catch(error){
      if(/account deletion in progress|account_deletion_locks|deletion.?lock/i.test(String(error?.message||error)))return json({ok:false,error:'Аккаунт находится в процессе удаления'},409);
      if(/mc_nickname already claimed|UNIQUE constraint failed: users\.mc_nickname/i.test(String(error?.message||error)))return json({ok:false,error:'Этот Minecraft никнейм уже привязан к другому аккаунту'},409);
      throw error;
    }
    // Repair legacy rows left behind by earlier ID changes, now that the new
    // nickname is saved. This does not claim a city when the nickname is ambiguous.
    try{await repairOrphanedTerritoryOwnersForUser(env,currentId,nickname)}catch(error){console.error('Territory owner repair after nickname edit:',error)}
    try{
      const skin=await syncGeyserSkinForUser(env,currentId,nickname,null,null,true);
      if(skin?.xuid)nextXuid=skin.xuid;
      if(skin?.skin_texture_id)nextTexture=skin.skin_texture_id;
      await env.DB.prepare(`UPDATE users SET xuid=?,skin_texture_id=? WHERE telegram_id=?`).bind(nextXuid,nextTexture,currentId).run();
    }catch(error){console.error('Geyser skin sync on nickname edit:',error)}
    return json({ok:true,user:{id:userDirectoryId,telegram_id:currentId,telegram_username:oldUser.telegram_username||null,mc_nickname:nickname,skin_texture_id:nextTexture,skin_url:skinUrlFromTexture(nextTexture,nickname)}});
  }

  const targetUser=await env.DB.prepare(`SELECT telegram_id,status FROM users WHERE telegram_id=? LIMIT 1`).bind(targetId).first();
  if(targetUser && ['verified','pending'].includes(String(targetUser.status||''))) return json({ok:false,error:'Новый Telegram ID уже принадлежит другому активному пользователю'},409);

  // Do not use Bot API/Geyser as a prerequisite for the ID transfer.
  // The new account can supply its username and skin automatically on its first login.
  const resolvedUsername=await getTelegramUsernameById(env,targetId);
  const username=resolvedUsername||null;
  // Transfer first. Skin synchronization happens afterwards and cannot break ownership/rights.
  try{
    await rekeyManagedUserId(env,{oldId:currentId,newId:targetId,username,nickname,xuid:null,skinTextureId:null});
  }catch(error){
    if(/mc_nickname already claimed|UNIQUE constraint failed: users\.mc_nickname/i.test(String(error?.message||error)))return json({ok:false,error:'Этот Minecraft никнейм уже привязан к другому аккаунту'},409);
    if(/UNIQUE constraint failed: (users\.telegram_id|user_directory\.telegram_id)/i.test(String(error?.message||error)))return json({ok:false,error:'Новый Telegram ID уже принадлежит другому активному пользователю'},409);
    return json({ok:false,error:error?.message||'Не удалось изменить Telegram ID'},409);
  }

  // Only retire the old recruitment contact after the identity batch commits.
  // A rejected/failed rekey must not mutate otherwise valid announcements.
  if(normalizeUsername(oldUser.telegram_username).toLowerCase()!==normalizeUsername(username).toLowerCase() && oldUser.telegram_username){
    const affected=await env.DB.prepare(`SELECT territory_id FROM recruitment WHERE enabled=1 AND contact_username IS NOT NULL AND lower(replace(contact_username,'@',''))=lower(replace(?,'@',''))`).bind(String(oldUser.telegram_username||'')).all();
    for(const row of affected.results||[]) await hideRecruitmentIfContactLost(env,row.territory_id,currentId,oldUser.telegram_username||'');
  }

  let finalXuid=null,finalTexture=null;
  try{
    const skin=await syncGeyserSkinForUser(env,targetId,nickname,null,null,true);
    finalXuid=skin?.xuid||null;finalTexture=skin?.skin_texture_id||null;
  }catch(error){console.error('Geyser skin sync on ID edit:',error)}

  return json({ok:true,user:{id:userDirectoryId,telegram_id:targetId,telegram_username:username,mc_nickname:nickname,skin_texture_id:finalTexture,skin_url:skinUrlFromTexture(finalTexture,nickname)}});
}

async function purgeLegacyRemovedUsers(env) {
  await ensureWorldTables(env);
  const rows=await env.DB.prepare(`SELECT telegram_id FROM users WHERE status='removed'`).all();
  for(const row of rows.results||[]){
    const tid=Number(row.telegram_id); if(!Number.isSafeInteger(tid)||tid<=0)continue;
    try{
      await env.DB.prepare(`INSERT OR IGNORE INTO account_deletion_locks(telegram_id,locked_at,reason) VALUES(?,?,'legacy_purge')`).bind(tid,Date.now()).run();
      await removeManagedUserRelations(env,tid);
      await env.DB.prepare(`DELETE FROM users WHERE telegram_id=?`).bind(tid).run();
      await env.DB.prepare(`DELETE FROM user_directory WHERE telegram_id=?`).bind(tid).run();
      await env.DB.prepare(`DELETE FROM account_deletion_locks WHERE telegram_id=?`).bind(tid).run();
    }catch(error){console.error('Legacy removed user cleanup error:',tid,error)}
  }
}

async function deleteManagedUser(request, env, userDirectoryId) {
  const auth = await requireMainInspector(request, env); if (auth.error) return auth.error;
  await ensureWorldTables(env);
  const existing=await env.DB.prepare(`SELECT id,telegram_id,telegram_username FROM user_directory WHERE id=? LIMIT 1`).bind(userDirectoryId).first();
  if(existing){
    const tid=Number(existing.telegram_id);
    const configuredMainInspector=String(env.INSPECTOR_CHAT_ID||'').trim();
    const configuredMainUsername=configuredMainInspector.replace(/^@+/,"").toLowerCase();
    const targetUsername=normalizeUsername(existing.telegram_username||"").replace(/^@+/,"").toLowerCase();
    const isMainInspector=String(tid)===configuredMainInspector || (
      !!configuredMainInspector && !/^[-]?\\d+$/.test(configuredMainInspector) &&
      !!targetUsername && targetUsername===configuredMainUsername
    );
    if(isMainInspector)return json({ok:false,error:'Главного инспектора удалить нельзя'},403);
    await env.DB.prepare(`INSERT OR IGNORE INTO account_deletion_locks(telegram_id,locked_at,reason) VALUES(?,?,'managed_delete')`).bind(tid,Date.now()).run();
    let deletionStage='relation_cleanup';
    try {
      await removeManagedUserRelations(env,tid);
      deletionStage='delete_user_profile';
      await env.DB.prepare(`DELETE FROM users WHERE telegram_id=?`).bind(tid).run();
      deletionStage='delete_user_directory';
      await env.DB.prepare(`DELETE FROM user_directory WHERE id=?`).bind(userDirectoryId).run();
      deletionStage='release_deletion_lock';
      await env.DB.prepare(`DELETE FROM account_deletion_locks WHERE telegram_id=?`).bind(tid).run();
      return json({ok:true,telegram_id:tid});
    } catch(error) {
      const errorMessage=String(error?.message||error);
      const cleanupStage=errorMessage.match(/account_cleanup_stage:([a-z_]+)/)?.[1]||deletionStage;
      const requestId=request.headers.get('cf-ray')||request.headers.get('x-request-id')||null;
      console.error('Managed account deletion blocked; lock retained:',JSON.stringify({event:'managed_account_deletion_failed',telegram_id:tid,cleanup_stage:cleanupStage,request_id:requestId,error:errorMessage}));
      return json({ok:false,code:'ACCOUNT_DELETION_INCOMPLETE',error:'Удаление не завершено; аккаунт временно заблокирован для повторных назначений. Повторите операцию.',cleanupStage,requestId},500);
    }
  }
  const pre=await env.DB.prepare(`SELECT id FROM pre_registered_users WHERE id=? AND hidden=0 LIMIT 1`).bind(userDirectoryId).first();
  if(pre){await env.DB.prepare(`UPDATE pre_registered_users SET hidden=1,updated_at=? WHERE id=?`).bind(Date.now(),userDirectoryId).run();return json({ok:true})}
  return json({ok:false,error:'Пользователь не найден'},404);
}

  return {
    syncUserDirectory,
    listManagedUsers,
    addManagedUser,
    reopenNicknameRegistration,
    updateManagedUser,
    purgeLegacyRemovedUsers,
    deleteManagedUser,
  };
}
