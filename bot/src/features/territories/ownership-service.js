export function createTerritoryOwnershipService({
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
        AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=u.telegram_id)
        AND lower(trim(u.mc_nickname))=lower(trim(?))
        AND (SELECT COUNT(*) FROM users eligible WHERE eligible.status='verified'
          AND lower(trim(eligible.mc_nickname))=lower(trim(?))
          AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=eligible.telegram_id))=1)`)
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
        AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=u.telegram_id)
        AND (lower(trim(u.mc_nickname))=lower(trim(?))
          OR lower(replace(trim(COALESCE(NULLIF(u.telegram_username,''),?)),'@',''))=lower(?))
        AND (SELECT COUNT(*) FROM users eligible WHERE eligible.status='verified'
          AND (lower(trim(eligible.mc_nickname))=lower(trim(?))
            OR lower(replace(trim(eligible.telegram_username),'@',''))=lower(?))
          AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=eligible.telegram_id))=1)`)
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


  return {
    repairOrphanedTerritoryOwnersForUser,
    buildOrphanedOwnerRepairStatement,
    buildUnclaimedOwnerRepairStatement,
  };
}
