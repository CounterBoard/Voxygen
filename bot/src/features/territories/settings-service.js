/**
 * Authenticated territory metadata and coordinate mutations.
 * The Worker retains HTTP dispatch; authorization, validation and persistence
 * dependencies are injected to keep the existing request contract unchanged.
 */
export function createTerritorySettingsService({
  requireUser,
  requireMainInspector,
  ensureWorldTables,
  isTerritoryManager,
  isValidWorldCoordinate,
  json,
} = {}) {
async function renameTerritory(request, env) {
  const auth=await requireUser(request,env);if(auth.error)return auth.error;let body;try{body=await request.json()}catch{return json({ok:false,error:'Invalid JSON'},400)}
  const territoryId=String(body?.territoryId||'').trim(),name=String(body?.name||'').trim();if(!territoryId||!name||name.length>80)return json({ok:false,error:'Название обязательно'},400);
  const territory=await env.DB.prepare(`SELECT owner_telegram_id FROM territories WHERE id=? AND status='approved'`).bind(territoryId).first();if(!territory||!(await isTerritoryManager(env,territoryId,auth.user.id)))return json({ok:false,error:'Недостаточно прав'},403);
  const updated=await env.DB.prepare(`UPDATE territories SET name=? WHERE id=? AND status='approved' AND EXISTS (
    SELECT 1 FROM users u WHERE u.telegram_id=? AND u.status='verified' AND trim(COALESCE(u.mc_nickname,''))<>''
      AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=u.telegram_id)
      AND (territories.owner_telegram_id=u.telegram_id OR EXISTS (
        SELECT 1 FROM territory_managers tm WHERE tm.territory_id=territories.id AND tm.telegram_id=u.telegram_id
      ))
  )`).bind(name,territoryId,Number(auth.user.id)).run();
  if(!updated.meta?.changes)return json({ok:false,error:'Права управления изменились. Обновите страницу.'},403);
  return json({ok:true,name});
}

async function updateTerritoryCoords(request, env) {
  const auth = await requireMainInspector(request, env);
  if (auth.error) return auth.error;

  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Invalid JSON" }, 400); }

  const territoryId = String(body?.territoryId || "").trim();
  const x = Number(body?.x);
  const z = Number(body?.z);

  if (!territoryId || !isValidWorldCoordinate(x, z)) {
    return json({ ok: false, error: "Invalid coordinates" }, 400);
  }

  await env.DB.prepare(`
    UPDATE territories SET coords = ? WHERE id = ?
  `).bind(`X ${x} / Z ${z}`, territoryId).run();

  return json({ ok: true });
}

async function saveCityAdditionalInfo(request, env) {
  const auth = await requireUser(request, env);
  if (auth.error) return auth.error;
  await ensureWorldTables(env);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const territoryId = String(body?.territoryId || '').trim();
  const value = String(body?.additionalInfo ?? body?.text ?? '').trim();
  if (!territoryId) return json({ ok: false, error: 'Выберите город' }, 400);
  if (value.length > 542) return json({ ok: false, error: 'Дополнительная информация не должна превышать 542 символа' }, 400);
  const city = await env.DB.prepare(`SELECT id,is_government,status FROM territories WHERE id=? LIMIT 1`).bind(territoryId).first();
  if (!city || city.status !== 'approved') return json({ ok: false, error: 'Город не найден' }, 404);
  if (Number(city.is_government || 0) === 1) return json({ ok: false, error: 'Для государственной территории это поле недоступно' }, 403);
  if (!(await isTerritoryManager(env, territoryId, Number(auth.user.id)))) return json({ ok: false, error: 'Изменять информацию может только основатель/мэр города' }, 403);
  const updated=await env.DB.prepare(`UPDATE territories SET additional_info=? WHERE id=? AND status='approved' AND COALESCE(is_government,0)<>1 AND EXISTS (
    SELECT 1 FROM users u WHERE u.telegram_id=? AND u.status='verified' AND trim(COALESCE(u.mc_nickname,''))<>''
      AND NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=u.telegram_id)
      AND (territories.owner_telegram_id=u.telegram_id OR EXISTS (
        SELECT 1 FROM territory_managers tm WHERE tm.territory_id=territories.id AND tm.telegram_id=u.telegram_id
      ))
  )`).bind(value,territoryId,Number(auth.user.id)).run();
  if(!updated.meta?.changes)return json({ok:false,error:'Права управления изменились. Обновите страницу.'},403);
  return json({ ok: true, additional_info: value });
}

  return { renameTerritory, updateTerritoryCoords, saveCityAdditionalInfo };
}
