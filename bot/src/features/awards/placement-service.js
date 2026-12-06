export function createTerritoryAwardPlacementService({
  requireUser,
  ensureWorldTables,
  isTerritoryManager,
  getRoleByTelegramId,
  json,
} = {}) {
  async function toggleTerritoryAwardPlacement(request, env) {
    const auth=await requireUser(request,env); if(auth.error)return auth.error;
    await ensureWorldTables(env);
    let body;try{body=await request.json()}catch{return json({ok:false,error:'Invalid JSON'},400)}
    const territoryId=String(body?.territoryId||'').trim(),awardId=String(body?.awardId||'').trim();
    if(!territoryId||!awardId)return json({ok:false,error:'Укажите территорию и награду'},400);
    const territory=await env.DB.prepare(`SELECT id,is_government FROM territories WHERE id=? AND status='approved'`).bind(territoryId).first();
    if(!territory)return json({ok:false,error:'Территория не найдена'},404);
    const isGovernment=Number(territory.is_government||0)===1;
    const role=await getRoleByTelegramId?.(env,auth.user.id,auth.user.username)||'user';
    const isMainInspector=role==='main_inspector';
    const canManageTerritory=isGovernment?isMainInspector:await isTerritoryManager(env,territoryId,auth.user.id);
    if(!canManageTerritory)return json({ok:false,error:isGovernment?'Только главный инспектор может размещать награды государственной территории':'Только основатель/мэр может размещать награды'},403);
    const award=await env.DB.prepare(`SELECT id,slot_index FROM territory_awards WHERE id=? AND territory_id=?`).bind(awardId,territoryId).first();
    if(!award)return json({ok:false,error:'Награда не найдена в инвентаре территории'},404);
    if(award.slot_index!==null&&award.slot_index!==undefined){
      const slot=Number(award.slot_index);
      const result=await env.DB.batch([
        env.DB.prepare(`UPDATE territory_awards SET slot_index=NULL WHERE id=? AND territory_id=? AND slot_index=? AND EXISTS(
          SELECT 1 FROM territories t JOIN users u ON u.telegram_id=? AND u.status='verified' AND trim(COALESCE(u.mc_nickname,''))<>''
            AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=u.telegram_id)
          WHERE t.id=? AND t.status='approved' AND ((COALESCE(t.is_government,0)=1 AND ?=1)
              OR (COALESCE(t.is_government,0)<>1 AND (t.owner_telegram_id=u.telegram_id OR EXISTS(SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=u.telegram_id))))
        )`).bind(awardId,territoryId,slot,Number(auth.user.id),territoryId,isMainInspector?1:0),
        env.DB.prepare(`WITH ordered AS (
          SELECT id,ROW_NUMBER() OVER (ORDER BY slot_index,id)-1 AS next_slot
          FROM territory_awards WHERE territory_id=? AND slot_index IS NOT NULL
        )
        UPDATE territory_awards SET slot_index=(SELECT next_slot FROM ordered WHERE ordered.id=territory_awards.id)
        WHERE territory_id=? AND slot_index IS NOT NULL AND changes()=1 AND EXISTS(
          SELECT 1 FROM territories t JOIN users u ON u.telegram_id=? AND u.status='verified' AND trim(COALESCE(u.mc_nickname,''))<>''
            AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=u.telegram_id)
          WHERE t.id=? AND t.status='approved' AND ((COALESCE(t.is_government,0)=1 AND ?=1)
              OR (COALESCE(t.is_government,0)<>1 AND (t.owner_telegram_id=u.telegram_id OR EXISTS(SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=u.telegram_id))))
        )`).bind(territoryId,territoryId,Number(auth.user.id),territoryId,isMainInspector?1:0),
      ]);
      if(!result[0]?.meta?.changes){
        const stillAuthorized=isGovernment?isMainInspector:await isTerritoryManager(env,territoryId,auth.user.id);
        if(!stillAuthorized)return json({ok:false,error:'Недостаточно прав'},403);
        return json({ok:false,error:'Размещение награды изменилось. Обновите страницу.'},409);
      }
      return json({ok:true,equipped:false,awardId});
    }
    const updated=await env.DB.prepare(`UPDATE territory_awards
      SET slot_index=(SELECT COALESCE(MAX(slot_index),-1)+1 FROM territory_awards WHERE territory_id=? AND slot_index IS NOT NULL)
      WHERE id=? AND territory_id=? AND slot_index IS NULL
        AND (SELECT COUNT(*) FROM territory_awards WHERE territory_id=? AND slot_index IS NOT NULL)<4
        AND EXISTS(SELECT 1 FROM territories t JOIN users u ON u.telegram_id=? AND u.status='verified' AND trim(COALESCE(u.mc_nickname,''))<>''
            AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=u.telegram_id)
          WHERE t.id=? AND t.status='approved' AND ((COALESCE(t.is_government,0)=1 AND ?=1)
              OR (COALESCE(t.is_government,0)<>1 AND (t.owner_telegram_id=u.telegram_id OR EXISTS(SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=u.telegram_id)))))`).bind(territoryId,awardId,territoryId,territoryId,Number(auth.user.id),territoryId,isMainInspector?1:0).run();
    if(!Number(updated.meta?.changes||0)){
      const current=await env.DB.prepare(`SELECT slot_index FROM territory_awards WHERE id=? AND territory_id=?`).bind(awardId,territoryId).first();
      const stillAuthorized=isGovernment?isMainInspector:await isTerritoryManager(env,territoryId,auth.user.id);
        if(!stillAuthorized)return json({ok:false,error:'Недостаточно прав'},403);
      if(current?.slot_index!==null&&current?.slot_index!==undefined)return json({ok:true,equipped:true,awardId,slotIndex:Number(current.slot_index)});
      return json({ok:false,error:'Максимум 4 награды на странице территории'},409);
    }
    const placed=await env.DB.prepare(`SELECT slot_index FROM territory_awards WHERE id=? AND territory_id=?`).bind(awardId,territoryId).first();
    return json({ok:true,equipped:true,awardId,slotIndex:Number(placed?.slot_index??0)});
  }

  return { toggleTerritoryAwardPlacement };
}
