export function createTerritoryOwnershipService({
  requireUser,
  ensureWorldTables,
  json,
  reconcileTerritoryVisualEquipment,
  evaluateAchievementsForTerritory,
} = {}) {
function buildOrphanedOwnerRepairStatement(env,{territoryId,staleOwnerId,telegramId,nickname,fallbackUsername}) {
  const tid=Number(telegramId),stale=Number(staleOwnerId),name=String(nickname||'').trim();
  const fallback=String(fallbackUsername||'').replace(/^@+/,'').trim();
  return env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,
      owner_telegram_username=(SELECT COALESCE(NULLIF(trim(u.telegram_username),''),?) FROM users u WHERE u.telegram_id=?),
      owner_input=(SELECT u.mc_nickname FROM users u WHERE u.telegram_id=?)
    WHERE id=? AND status='approved' AND owner_telegram_id=?
      AND NOT EXISTS(SELECT 1 FROM users current_owner
        WHERE current_owner.telegram_id=territories.owner_telegram_id AND current_owner.status='verified')
      AND EXISTS(SELECT 1 FROM users u WHERE u.telegram_id=? AND u.status='verified'
        AND trim(COALESCE(u.mc_nickname,''))<>''
        AND lower(trim(u.mc_nickname))=lower(trim(?))
        AND (SELECT COUNT(*) FROM users eligible WHERE eligible.status='verified'
          AND lower(trim(eligible.mc_nickname))=lower(trim(?)))=1)`)
    .bind(tid,fallback,tid,tid,String(territoryId),stale,tid,name,name);
}

function buildUnclaimedOwnerRepairStatement(env,{territoryId,telegramId,nickname,fallbackUsername,ownerInput}) {
  const tid=Number(telegramId),name=String(nickname||'').trim();
  const fallback=String(fallbackUsername||'').replace(/^@+/,'').trim();
  const input=String(ownerInput||'').trim(),inputUsername=input.replace(/^@+/,'');
  return env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,
      owner_telegram_username=(SELECT COALESCE(NULLIF(trim(u.telegram_username),''),?) FROM users u WHERE u.telegram_id=?),
      owner_input=(SELECT u.mc_nickname FROM users u WHERE u.telegram_id=?)
    WHERE id=? AND status='approved' AND owner_telegram_id IS NULL
      AND EXISTS(SELECT 1 FROM users u WHERE u.telegram_id=? AND u.status='verified'
        AND trim(COALESCE(u.mc_nickname,''))<>''
        AND (lower(trim(u.mc_nickname))=lower(trim(?))
          OR lower(replace(trim(COALESCE(NULLIF(u.telegram_username,''),?)),'@',''))=lower(?))
        AND (SELECT COUNT(*) FROM users eligible WHERE eligible.status='verified'
          AND (lower(trim(eligible.mc_nickname))=lower(trim(?))
            OR lower(replace(trim(eligible.telegram_username),'@',''))=lower(?)))=1)`)
    .bind(tid,fallback,tid,tid,String(territoryId),tid,input,fallback,inputUsername,input,inputUsername);
}

async function repairOrphanedTerritoryOwnersForUser(env, telegramId, nickname) {
  const tid=Number(telegramId||0),name=String(nickname||'').trim();
  if(!Number.isSafeInteger(tid)||tid<=0||!name)return;
  const user=await env.DB.prepare(`SELECT telegram_username,mc_nickname,status FROM users WHERE telegram_id=? LIMIT 1`).bind(tid).first();
  if(user?.status!=='verified')return;
  const username=String(user.telegram_username||'').replace(/^@+/,'').trim();

  const orphaned=await env.DB.prepare(`
    SELECT t.id,t.owner_telegram_id,t.owner_input
    FROM territories t
    LEFT JOIN users current_owner ON current_owner.telegram_id=t.owner_telegram_id AND current_owner.status='verified'
    WHERE t.status='approved' AND t.owner_telegram_id IS NOT NULL
      AND lower(trim(COALESCE(t.owner_input,'')))=lower(trim(?))
      AND current_owner.telegram_id IS NULL
  `).bind(name).all();
  for(const row of orphaned.results||[]){
    const matches=await env.DB.prepare(`SELECT telegram_id FROM users WHERE status='verified' AND lower(trim(mc_nickname))=lower(trim(?))`).bind(name).all();
    if((matches.results||[]).length!==1||Number(matches.results[0].telegram_id)!==tid)continue;
    const staleOwnerId=Number(row.owner_telegram_id);
    const transition=await env.DB.batch([
      buildOrphanedOwnerRepairStatement(env,{territoryId:row.id,staleOwnerId,telegramId:tid,nickname:user.mc_nickname||name,fallbackUsername:user.telegram_username||''}),
      env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id IN (?,?)
        AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
        .bind(row.id,staleOwnerId,tid,row.id,tid),
      env.DB.prepare(`DELETE FROM city_memberships WHERE territory_id=? AND telegram_id=?
        AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
        .bind(row.id,staleOwnerId,row.id,tid),
      env.DB.prepare(`DELETE FROM city_memberships WHERE territory_id=? AND telegram_id=?
        AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
        .bind(row.id,tid,row.id,tid),
    ]);
    if(!transition[0]?.meta?.changes)continue;
    await reconcileTerritoryVisualEquipment(env,row.id).catch(error=>console.error('Equipment reconciliation after owner repair:',error));
  }

  // Approved applications can retain an owner_input even when the Telegram account
  // was not registered yet. Bind the owner later only when the identity is unique.
  const unclaimed=await env.DB.prepare(`
    SELECT id,owner_input FROM territories WHERE status='approved' AND owner_telegram_id IS NULL
      AND (lower(trim(owner_input))=lower(trim(?)) OR lower(replace(trim(owner_input),'@',''))=lower(?))
  `).bind(name,username).all();
  for(const row of unclaimed.results||[]){
    const candidates=await env.DB.prepare(`
      SELECT telegram_id FROM users WHERE status='verified'
        AND (lower(trim(mc_nickname))=lower(trim(?)) OR lower(replace(trim(telegram_username),'@',''))=lower(?))
    `).bind(String(row.owner_input||''),String(row.owner_input||'').replace(/^@+/,'')).all();
    if((candidates.results||[]).length!==1||Number(candidates.results[0].telegram_id)!==tid)continue;
    const transition=await env.DB.batch([
      buildUnclaimedOwnerRepairStatement(env,{territoryId:row.id,telegramId:tid,nickname:user.mc_nickname||name,fallbackUsername:user.telegram_username||'',ownerInput:row.owner_input}),
      env.DB.prepare(`DELETE FROM city_memberships WHERE territory_id=? AND telegram_id=?
        AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
        .bind(row.id,tid,row.id,tid),
      env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=?
        AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
        .bind(row.id,tid,row.id,tid),
    ]);
    if(!transition[0]?.meta?.changes)continue;
    await evaluateAchievementsForTerritory(env,row.id).catch(error=>console.error('Achievement evaluation after delayed owner binding:',error));
  }
}

function buildFounderClaimStatement(env,territoryId,telegramId,fallbackUsername) {
  const tid=Number(telegramId);
  const fallback=String(fallbackUsername||'').replace(/^@+/,'').trim();
  return env.DB.prepare(`UPDATE territories SET
      owner_telegram_id=?,
      owner_telegram_username=(SELECT COALESCE(NULLIF(trim(u.telegram_username),''),?) FROM users u WHERE u.telegram_id=?),
      owner_input=(SELECT u.mc_nickname FROM users u WHERE u.telegram_id=?)
    WHERE id=? AND status='approved' AND owner_telegram_id IS NULL
      AND EXISTS(SELECT 1 FROM users u WHERE u.telegram_id=? AND u.status='verified'
        AND trim(COALESCE(u.mc_nickname,''))<>''
        AND (lower(trim(owner_input))=lower(trim(u.mc_nickname))
          OR lower(replace(trim(owner_input),'@',''))=lower(replace(trim(COALESCE(NULLIF(u.telegram_username,''),?)),'@',''))))`)
    .bind(tid,fallback,tid,tid,String(territoryId||'').trim(),tid,fallback);
}

async function claimTerritoryOwner(request, env) {
  const auth=await requireUser(request,env);
  if(auth.error)return auth.error;
  await ensureWorldTables(env);
  let body;
  try{body=await request.json()}catch{return json({ok:false,error:'Invalid JSON'},400)}
  const territoryId=String(body?.territoryId||'').trim();
  if(!territoryId)return json({ok:false,error:'territoryId is required'},400);

  const [territory,user]=await Promise.all([
    env.DB.prepare(`SELECT id,owner_input,owner_telegram_id FROM territories WHERE id=? AND status='approved'`).bind(territoryId).first(),
    env.DB.prepare(`SELECT telegram_username,mc_nickname,status FROM users WHERE telegram_id=? LIMIT 1`).bind(Number(auth.user.id)).first(),
  ]);
  if(!territory)return json({ok:false,error:'City not found'},404);
  if(Number(territory.owner_telegram_id||0)===Number(auth.user.id))return json({ok:true,changed:false});
  if(territory.owner_telegram_id)return json({ok:false,error:'City already has another founder/mayor'},403);
  if(user?.status!=='verified'||!String(user.mc_nickname||'').trim())return json({ok:false,error:'Для назначения основателем нужен подтверждённый Minecraft-никнейм'},403);

  const ownerInput=String(territory.owner_input||'').trim();
  const username=String(user.telegram_username||auth.user.username||'').replace(/^@+/,'').trim();
  const matchesNickname=ownerInput.toLowerCase()===String(user.mc_nickname).trim().toLowerCase();
  const matchesUsername=ownerInput.replace(/^@+/,'').toLowerCase()===username.toLowerCase()&&Boolean(username);
  if(!matchesNickname&&!matchesUsername)return json({ok:false,error:'Эта территория указана для другого владельца'},403);

  const transition=await env.DB.batch([
    buildFounderClaimStatement(env,territoryId,Number(auth.user.id),user.telegram_username||auth.user.username||''),
    env.DB.prepare(`DELETE FROM city_memberships WHERE territory_id=? AND telegram_id=?
      AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
      .bind(territoryId,Number(auth.user.id),territoryId,Number(auth.user.id)),
    env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=?
      AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
      .bind(territoryId,Number(auth.user.id),territoryId,Number(auth.user.id)),
  ]);
  if(!transition[0]?.meta?.changes){
    const fresh=await env.DB.prepare(`SELECT owner_telegram_id FROM territories WHERE id=?`).bind(territoryId).first();
    if(Number(fresh?.owner_telegram_id||0)===Number(auth.user.id))return json({ok:true,changed:false});
    return json({ok:false,error:'Территорию уже успел занять другой пользователь. Обновите данные.'},409);
  }
  await evaluateAchievementsForTerritory(env,territoryId).catch(error=>console.error('Achievement evaluation after founder claim:',error));
  return json({ok:true,changed:true});
}

  return {
    repairOrphanedTerritoryOwnersForUser,
    buildOrphanedOwnerRepairStatement,
    buildUnclaimedOwnerRepairStatement,
    claimTerritoryOwner,
    buildFounderClaimStatement,
  };
}
