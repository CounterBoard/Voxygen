export function createTerritoryManagerReadService({ skinUrlFromTexture } = {}) {
async function getTerritoryManagerRows(env, territoryId) {
  const tid=String(territoryId||'').trim();
  if(!tid)return [];
  const territory=await env.DB.prepare(`SELECT id,owner_telegram_id,owner_telegram_username FROM territories WHERE id=? AND status='approved'`).bind(tid).first();
  if(!territory)return [];
  const rows=await env.DB.prepare(`
    SELECT tm.telegram_id,tm.granted_by,tm.granted_at,u.telegram_username,u.mc_nickname,u.xuid,u.skin_texture_id
    FROM territory_managers tm LEFT JOIN users u ON u.telegram_id=tm.telegram_id
    WHERE tm.territory_id=? ORDER BY tm.granted_at ASC
  `).bind(tid).all();
  const result=[];
  if(territory.owner_telegram_id){
    const owner=await env.DB.prepare(`SELECT telegram_username,mc_nickname,xuid,skin_texture_id FROM users WHERE telegram_id=?`).bind(Number(territory.owner_telegram_id)).first();
    result.push({telegram_id:Number(territory.owner_telegram_id),telegram_username:owner?.telegram_username||territory.owner_telegram_username||null,mc_nickname:owner?.mc_nickname||null,xuid:owner?.xuid||null,skin_texture_id:owner?.skin_texture_id||null,skin_url:skinUrlFromTexture(owner?.skin_texture_id,owner?.mc_nickname),role:'founder'});
  }
  for(const r of rows.results||[]) if(!result.some(x=>String(x.telegram_id)===String(r.telegram_id))) result.push({...r,skin_url:skinUrlFromTexture(r.skin_texture_id,r.mc_nickname),role:'founder'});
  return result;
}

const {
  shouldReceiveTerritoryNotification,
  sendTerritoryNotificationToUser,
  notifyTerritoryManagers,
  notifyTerritoryManagersDirect,
  notifyBankerOfPurchase,
} = createTelegramNotificationsService({
  ensureUserPreferenceTables,
  isTerritoryManager,
  getTerritoryManagerRows,
  telegram,
  escapeHtml,
  formatTelegramNickname,
});

async function getTreasuryManagerCities(env, telegramId) {
  const uid=Number(telegramId||0); if(!uid)return [];
  const rows=await env.DB.prepare(`
    SELECT t.id,t.name FROM territories t
    WHERE t.status='approved' AND (t.owner_telegram_id=? OR EXISTS(SELECT 1 FROM territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=?))
    ORDER BY t.created_at ASC
  `).bind(uid,uid).all();
  return rows.results||[];
}

  return { getTerritoryManagerRows, getTreasuryManagerCities };
}
