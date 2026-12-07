export function createManagerChangeService({
  telegram,
  escapeHtml,
  hideRecruitmentIfContactLost,
  notifyTerritoryManagers,
  evaluateAchievementsForTerritory,
  ensureFirstCityMarker,
} = {}) {
  async function applyManagerChange(env,{territoryId,targetId,action,initiatorId=null}) {
    const territory=await env.DB.prepare(`SELECT id,name,owner_telegram_id FROM territories WHERE id=? AND status='approved'`).bind(territoryId).first();
    if(!territory||!['promote','demote'].includes(action))return false;

    const now=Date.now();
    let targetWasOwner=Number(territory.owner_telegram_id||0)===Number(targetId);
    let changed=false;

    if(action==='promote'){
      const manager=await env.DB.prepare(`SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first();
      const member=await env.DB.prepare(`SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first();
      const ownerMissing=!Number(territory.owner_telegram_id||0);
      if(manager&&!member) {
        // Repair a legacy manager-only territory whose owner fields were never
        // assigned when its first resident was promoted.
        if(ownerMissing){
          const existingManager=await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'' LIMIT 1`).bind(targetId).first();
          if(!existingManager)return false;
          await env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,owner_telegram_username=?,owner_input=?
            WHERE id=? AND status='approved' AND COALESCE(owner_telegram_id,0)=0
              AND EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?)
              AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)`)
            .bind(targetId,existingManager.telegram_username||null,existingManager.mc_nickname,territoryId,territoryId,targetId,targetId).run();
          const repaired=await env.DB.prepare(`SELECT owner_telegram_id FROM territories WHERE id=?`).bind(territoryId).first();
          if(Number(repaired?.owner_telegram_id||0)!==targetId)return false;
          if(typeof ensureFirstCityMarker==='function'){
            try{await ensureFirstCityMarker(env,territoryId)}catch(error){console.error('First city marker repair after owner recovery:',territoryId,error)}
          }
        }
        return true;
      }
      if(!member)return false;

      const targetUser=ownerMissing
        ? await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'' LIMIT 1`).bind(targetId).first()
        : null;
      if(ownerMissing&&!targetUser)return false;
      const promotionStatements=[
        env.DB.prepare(`INSERT OR IGNORE INTO territory_managers(territory_id,telegram_id,granted_by,granted_at)
          SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=?) AND EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'')
            AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
            AND EXISTS(SELECT 1 FROM territories t WHERE t.id=? AND t.status='approved'
              AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
              AND (t.owner_telegram_id=? OR EXISTS(SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=?)))`)
          .bind(territoryId,targetId,Number(initiatorId||targetId),now,territoryId,targetId,targetId,targetId,territoryId,Number(initiatorId||0),Number(initiatorId||0),Number(initiatorId||0)),
      ];
      if(ownerMissing)promotionStatements.push(
        env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,owner_telegram_username=?,owner_input=?
          WHERE id=? AND status='approved' AND COALESCE(owner_telegram_id,0)=0
            AND EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?)
            AND EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'')
            AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)`)
          .bind(targetId,targetUser.telegram_username||null,targetUser.mc_nickname,territoryId,territoryId,targetId,targetId,targetId)
      );
      promotionStatements.push(
        env.DB.prepare(`DELETE FROM city_memberships WHERE territory_id=? AND telegram_id=?
          AND EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?)
            AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
            AND EXISTS(SELECT 1 FROM territories t WHERE t.id=? AND t.status='approved'
              AND COALESCE(t.owner_telegram_id,0)<>0
              AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
              AND (t.owner_telegram_id=? OR EXISTS(SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=?)))`)
          .bind(territoryId,targetId,territoryId,targetId,targetId,territoryId,Number(initiatorId||0),Number(initiatorId||0),Number(initiatorId||0))
      );
      await env.DB.batch(promotionStatements);
      const [freshManager,freshMember,freshTerritory]=await Promise.all([
        env.DB.prepare(`SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first(),
        env.DB.prepare(`SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first(),
        env.DB.prepare(`SELECT owner_telegram_id FROM territories WHERE id=?`).bind(territoryId).first(),
      ]);
      changed=Boolean(freshManager&&!freshMember&&Number(freshTerritory?.owner_telegram_id||0)!==0);
      if(!changed){
        if(ownerMissing&&!Number(freshTerritory?.owner_telegram_id||0)){
          try{await env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=? AND NOT EXISTS(SELECT 1 FROM territories WHERE id=? AND COALESCE(owner_telegram_id,0)<>0)`).bind(territoryId,targetId,territoryId).run()}catch(error){console.error('Failed to roll back first-manager promotion without owner:',territoryId,targetId,error)}
        }
        return false;
      }
      if(ownerMissing&&Number(freshTerritory?.owner_telegram_id||0)===targetId&&typeof ensureFirstCityMarker==='function'){
        try{await ensureFirstCityMarker(env,territoryId)}catch(error){console.error('First city marker assignment after first owner promotion:',territoryId,error)}
      }
      try{await telegram(env,'sendMessage',{chat_id:targetId,text:`✅ Вы стали основателем/мэром города «${escapeHtml(territory.name)}». Теперь у вас те же права управления городом.`,parse_mode:'HTML'})}catch{}
    } else if(targetWasOwner) {
      const nextOwnerId=Number(initiatorId||0)===Number(targetId)
        ? Number((await env.DB.prepare(`SELECT telegram_id FROM territory_managers WHERE territory_id=? AND telegram_id<>? ORDER BY granted_at ASC, telegram_id ASC LIMIT 1`).bind(territoryId,targetId).first())?.telegram_id||0)
        : Number(initiatorId||0);
      if(!nextOwnerId||nextOwnerId===Number(targetId))return false;
      const [nextOwner,nextOwnerManager]=await Promise.all([
        env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>''`).bind(nextOwnerId).first(),
        env.DB.prepare(`SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,nextOwnerId).first(),
      ]);
      if(!nextOwner||!nextOwnerManager)return false;

      await env.DB.batch([
        env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,owner_telegram_username=?,owner_input=?
          WHERE id=? AND status='approved' AND owner_telegram_id=?
            AND EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?)
            AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
            AND (owner_telegram_id=? OR EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?))`)
          .bind(nextOwnerId,nextOwner.telegram_username||null,nextOwner.mc_nickname||'',territoryId,targetId,territoryId,nextOwnerId,Number(initiatorId||0),Number(initiatorId||0),territoryId,Number(initiatorId||0)),
        env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id IN (?,?)
          AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
          .bind(territoryId,targetId,nextOwnerId,territoryId,nextOwnerId),
        env.DB.prepare(`INSERT OR IGNORE INTO city_memberships(telegram_id,territory_id,joined_at)
          SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
          .bind(targetId,territoryId,now,territoryId,nextOwnerId),
      ]);
      const [freshTerritory,freshManager,freshMember]=await Promise.all([
        env.DB.prepare(`SELECT owner_telegram_id FROM territories WHERE id=?`).bind(territoryId).first(),
        env.DB.prepare(`SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first(),
        env.DB.prepare(`SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first(),
      ]);
      changed=Number(freshTerritory?.owner_telegram_id||0)===nextOwnerId&&!freshManager&&Boolean(freshMember);
      if(!changed)return false;
      try{await telegram(env,'sendMessage',{chat_id:targetId,text:`ℹ️ В городе «${escapeHtml(territory.name)}» вы больше не являетесь основателем/мэром.`,parse_mode:'HTML'})}catch{}
    } else {
      const [manager,member]=await Promise.all([
        env.DB.prepare(`SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first(),
        env.DB.prepare(`SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first(),
      ]);
      if(!manager&&member)return true; // already demoted; safe retry
      if(!manager)return false;
      await env.DB.batch([
        env.DB.prepare(`INSERT OR IGNORE INTO city_memberships(telegram_id,territory_id,joined_at)
          SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=?) AND EXISTS(SELECT 1 FROM users WHERE telegram_id=? AND status='verified' AND trim(COALESCE(mc_nickname,''))<>'')
            AND EXISTS(SELECT 1 FROM territories t WHERE t.id=? AND t.status='approved'
              AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
              AND (t.owner_telegram_id=? OR EXISTS(SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=?)))`)
          .bind(targetId,territoryId,now,territoryId,targetId,targetId,territoryId,Number(initiatorId||0),Number(initiatorId||0),Number(initiatorId||0)),
        env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=?
          AND EXISTS(SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=?)
            AND EXISTS(SELECT 1 FROM territories t WHERE t.id=? AND t.status='approved'
              AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=?)
              AND (t.owner_telegram_id=? OR EXISTS(SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=?)))`)
          .bind(territoryId,targetId,territoryId,targetId,territoryId,Number(initiatorId||0),Number(initiatorId||0),Number(initiatorId||0)),
      ]);
      const [freshManager,freshMember]=await Promise.all([
        env.DB.prepare(`SELECT 1 FROM territory_managers WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first(),
        env.DB.prepare(`SELECT 1 FROM city_memberships WHERE territory_id=? AND telegram_id=? LIMIT 1`).bind(territoryId,targetId).first(),
      ]);
      changed=Boolean(!freshManager&&freshMember);
      if(!changed)return false;
      try{await telegram(env,'sendMessage',{chat_id:targetId,text:`ℹ️ В городе «${escapeHtml(territory.name)}» вы снова обычный житель.`,parse_mode:'HTML'})}catch{}
    }

    if(action==='demote') await hideRecruitmentIfContactLost(env,territoryId,targetId);
    const msg=action==='promote'
      ? `👑 Новый основатель/мэр утверждён в городе «${escapeHtml(territory.name)}».`
      : `ℹ️ В городе «${escapeHtml(territory.name)}» изменён состав основателей/мэров.`;
    await notifyTerritoryManagers(env,territoryId,msg,null);
    await evaluateAchievementsForTerritory(env,territoryId).catch(error=>console.error('Achievement evaluation after manager role change:',error));
    return changed;
  }

  return { applyManagerChange };
}
