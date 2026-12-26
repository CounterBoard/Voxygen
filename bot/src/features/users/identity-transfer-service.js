export function createIdentityTransferService({
  ensureRecruitmentTable,
  ensureManagerChangeTables,
  ensureUserPreferenceTables,
  ensureEventsTables,
  ensureApprovalSessionsTable,
  ensureGlobalSettingsTable,
  normalizeUsername,
  reconcileTerritoryVisualEquipment,
} = {}) {
function buildStaleDestinationOwnerTransferStatements(env,territoryId,staleOwnerId) {
  const territory=String(territoryId||'').trim();
  const staleId=Number(staleOwnerId);
  const eligibleManager=`SELECT tm.telegram_id FROM territory_managers tm
    JOIN users u ON u.telegram_id=tm.telegram_id AND u.status='verified'
    WHERE tm.territory_id=territories.id AND tm.telegram_id<>?
      AND trim(COALESCE(u.mc_nickname,''))<>''
      AND NOT EXISTS(SELECT 1 FROM account_deletion_locks dl WHERE dl.telegram_id=tm.telegram_id)
    ORDER BY tm.granted_at ASC,tm.telegram_id ASC LIMIT 1`;
  const update=env.DB.prepare(`UPDATE territories SET
    owner_telegram_id=(${eligibleManager}),
    owner_telegram_username=(SELECT u.telegram_username FROM territory_managers tm
      JOIN users u ON u.telegram_id=tm.telegram_id AND u.status='verified'
      WHERE tm.territory_id=territories.id AND tm.telegram_id<>?
        AND trim(COALESCE(u.mc_nickname,''))<>''
      AND NOT EXISTS(SELECT 1 FROM account_deletion_locks dl WHERE dl.telegram_id=tm.telegram_id)
      ORDER BY tm.granted_at ASC,tm.telegram_id ASC LIMIT 1),
    owner_input=COALESCE((SELECT u.mc_nickname FROM territory_managers tm
      JOIN users u ON u.telegram_id=tm.telegram_id AND u.status='verified'
      WHERE tm.territory_id=territories.id AND tm.telegram_id<>?
        AND trim(COALESCE(u.mc_nickname,''))<>''
      AND NOT EXISTS(SELECT 1 FROM account_deletion_locks dl WHERE dl.telegram_id=tm.telegram_id)
      ORDER BY tm.granted_at ASC,tm.telegram_id ASC LIMIT 1),'')
    WHERE id=? AND status='approved' AND owner_telegram_id=?`)
    .bind(staleId,staleId,staleId,territory,staleId);
  // Remove the manager row belonging to the resulting owner, but only while
  // the territory still names that same Telegram ID as its owner.
  const removeOwnerManager=env.DB.prepare(`DELETE FROM territory_managers
    WHERE territory_id=? AND telegram_id=(
      SELECT owner_telegram_id FROM territories
      WHERE id=? AND owner_telegram_id IS NOT NULL AND owner_telegram_id<>?
    )
    AND EXISTS(SELECT 1 FROM territories
      WHERE id=? AND owner_telegram_id=territory_managers.telegram_id)`)
    .bind(territory,territory,staleId,territory);
  const removeStaleManager=env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=?`)
    .bind(territory,staleId);
  return [update,removeOwnerManager,removeStaleManager];
}

async function rekeyManagedUserId(env,{oldId,newId,username,nickname,xuid,skinTextureId}) {
  const oldTid=Number(oldId),newTid=Number(newId);
  if(oldTid===newTid)return;
  if(!Number.isSafeInteger(oldTid)||!Number.isSafeInteger(newTid)||oldTid<=0||newTid<=0) throw new Error('Некорректный Telegram ID');
  // Never merge an identity into or out of an account whose deletion cleanup
  // is in progress. The trigger barrier remains authoritative for races after
  // this read; the D1 batch is atomic and will roll back if a lock appears later.
  const deletionLocks=await env.DB.prepare(`SELECT telegram_id FROM account_deletion_locks WHERE telegram_id IN (?,?)`).bind(oldTid,newTid).all();
  if((deletionLocks.results||[]).length){
    throw new Error('Нельзя изменить Telegram ID: один из аккаунтов находится в процессе удаления');
  }
  await ensureRecruitmentTable(env);
  await ensureManagerChangeTables(env);
  await ensureUserPreferenceTables(env);
  await ensureEventsTables(env);
  if(ensureApprovalSessionsTable) await ensureApprovalSessionsTable(env);
  if(ensureGlobalSettingsTable) await ensureGlobalSettingsTable(env);

  const oldUser=await env.DB.prepare(`SELECT telegram_id,telegram_username,mc_nickname,status,created_at,xuid,skin_texture_id FROM users WHERE telegram_id=? LIMIT 1`).bind(oldTid).first();
  if(!oldUser) throw new Error('Пользователь с текущим Telegram ID не найден');

  const targetUser=await env.DB.prepare(`SELECT telegram_id,status,telegram_username,mc_nickname FROM users WHERE telegram_id=? LIMIT 1`).bind(newTid).first();
  if(targetUser && ['verified','pending'].includes(String(targetUser.status||''))) {
    throw new Error('Новый Telegram ID уже принадлежит другому активному пользователю');
  }

  // A destination ID may still identify a deleted account's retained author history.
  // Never merge that history into the source identity or grant the source account its controls.
  const targetHistory=await env.DB.prepare(`
    SELECT
      EXISTS(SELECT 1 FROM comments WHERE telegram_id=?) AS has_comments,
      EXISTS(SELECT 1 FROM comment_replies WHERE telegram_id=?) AS has_replies,
      EXISTS(SELECT 1 FROM screenshots WHERE telegram_id=?) AS has_screenshots,
      EXISTS(SELECT 1 FROM events WHERE created_by=?) AS has_events
  `).bind(newTid,newTid,newTid,newTid).first();
  if(Number(targetHistory?.has_comments||0)||Number(targetHistory?.has_replies||0)||Number(targetHistory?.has_screenshots||0)||Number(targetHistory?.has_events||0)){
    throw new Error('Новый Telegram ID уже связан с сохранённой историей другого автора. Перенос отменён без изменений.');
  }

  // A deleted/legacy account may have historical records under this Telegram ID.
  // Its ACTIVE data must be discarded before the identity is moved here, while
  // comments/screenshots/ratings are intentionally kept as history.
  const targetDirectory=await env.DB.prepare(`SELECT id FROM user_directory WHERE telegram_id=? LIMIT 1`).bind(newTid).first();
  const targetVisualCities=await env.DB.prepare(`
    SELECT territory_id FROM city_memberships WHERE telegram_id=?
    UNION SELECT territory_id FROM territory_managers WHERE telegram_id=?
    UNION SELECT id AS territory_id FROM territories WHERE owner_telegram_id=? AND status='approved'
    UNION SELECT territory_id FROM city_customization WHERE marker_item_id IN (SELECT item_id FROM user_items WHERE telegram_id=?)
  `).bind(newTid,newTid,newTid,newTid).all();
  const targetOwned=await env.DB.prepare(`SELECT id,name,owner_telegram_username FROM territories WHERE owner_telegram_id=? AND status='approved'`).bind(newTid).all();
  const targetUsername=normalizeUsername(targetUser?.telegram_username||'');
  const targetNickname=String(targetUser?.mc_nickname||'').trim()||null;
  const statements=[];
  const now=Date.now();

  if(targetUser){
    try {
      statements.push(env.DB.prepare(`UPDATE comments SET author_mc_nickname=COALESCE(author_mc_nickname,?) WHERE telegram_id=?`).bind(targetNickname,newTid));
      statements.push(env.DB.prepare(`UPDATE screenshots SET author_mc_nickname=COALESCE(author_mc_nickname,?) WHERE telegram_id=?`).bind(targetNickname,newTid));
    } catch {}
  }

  // Remove stale/deleted target-account ownership. If other managers exist,
  // the earliest one inherits ownership; otherwise the territory becomes ownerless.
  for(const territory of targetOwned.results||[]){
    // Keep the stale destination-owner handoff inside the same D1 batch as
    // the identity rekey. The UPDATE chooses the eligible manager at write
    // time and only succeeds while this territory still belongs to newTid.
    statements.push(...buildStaleDestinationOwnerTransferStatements(env,territory.id,newTid));
    if(targetUsername){
      statements.push(env.DB.prepare(`UPDATE recruitment SET enabled=0,contact_username=NULL,updated_at=? WHERE territory_id=? AND enabled=1 AND contact_username IS NOT NULL AND lower(replace(contact_username,'@',''))=lower(replace(?,'@',''))`).bind(now,territory.id,targetUsername));
    }
  }

  // A stale destination account must not remain the contact for any active recruitment announcement.
  if(targetUsername && targetUsername.toLowerCase()!==normalizeUsername(oldUser.telegram_username||'').toLowerCase()){
    statements.push(env.DB.prepare(`UPDATE recruitment SET enabled=0,contact_username=NULL,updated_at=? WHERE enabled=1 AND contact_username IS NOT NULL AND lower(replace(contact_username,'@',''))=lower(replace(?,'@',''))`).bind(now,targetUsername));
  }

  // Remove all other ACTIVE relations belonging to the stale/deleted target ID.
  statements.push(env.DB.prepare(`DELETE FROM city_memberships WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM territory_managers WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM user_items WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM user_currency WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM user_preferences WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM territory_notification_preferences WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM event_reminders WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM event_create_requests WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`UPDATE inspectors SET added_by=NULL WHERE added_by=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM inspectors WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM ratings WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM inspector_ratings WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM financial_operations WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM bank_transactions WHERE actor_telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`UPDATE bank_transactions SET target_telegram_id=NULL,target_query='' WHERE target_telegram_id=? AND actor_telegram_id<>?`).bind(newTid,newTid));
  statements.push(env.DB.prepare(`DELETE FROM gem_spend_log WHERE telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM visual_discount_operations WHERE actor_telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`UPDATE territory_managers SET granted_by=0 WHERE granted_by=?`).bind(newTid));
  statements.push(env.DB.prepare(`UPDATE territories SET requested_by_id=0 WHERE requested_by_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`UPDATE territory_awards SET awarded_by_telegram_id=0 WHERE awarded_by_telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`UPDATE customization_categories SET created_by=0 WHERE created_by=?`).bind(newTid));
  statements.push(env.DB.prepare(`UPDATE customization_items SET created_by=0 WHERE created_by=?`).bind(newTid));
  statements.push(env.DB.prepare(`UPDATE telegram_award_packs SET added_by_telegram_id=0 WHERE added_by_telegram_id=?`).bind(newTid));
  statements.push(env.DB.prepare(`UPDATE customization_discounts SET updated_by_telegram_id=NULL WHERE updated_by_telegram_id=?`).bind(newTid));
  if(ensureGlobalSettingsTable){
    statements.push(env.DB.prepare(`UPDATE theme_access_settings SET updated_by=0 WHERE updated_by=?`).bind(newTid));
    statements.push(env.DB.prepare(`UPDATE global_setting_overrides SET updated_by=0 WHERE updated_by=?`).bind(newTid));
  }
  statements.push(env.DB.prepare(`UPDATE screenshots SET moderated_by=0 WHERE moderated_by=?`).bind(newTid));
  statements.push(env.DB.prepare(`DELETE FROM manager_change_votes WHERE request_id IN
    (SELECT id FROM manager_change_requests WHERE target_telegram_id=? OR initiator_telegram_id=?)`).bind(newTid,newTid));
  statements.push(env.DB.prepare(`DELETE FROM manager_change_votes WHERE voter_telegram_id=?`).bind(newTid));
  // Remove destination-account workflows; source workflows already being finalized are cancelled.
  statements.push(env.DB.prepare(`DELETE FROM manager_change_requests WHERE target_telegram_id=? OR initiator_telegram_id=?`).bind(newTid,newTid));
  statements.push(env.DB.prepare(`DELETE FROM territory_approval_sessions WHERE inspector_chat_id=?`).bind(String(newTid)));
  statements.push(env.DB.prepare(`UPDATE manager_change_requests SET status='rejected',decided_at=?,finalizing_at=NULL
    WHERE status='finalizing' AND (target_telegram_id=? OR initiator_telegram_id=?)`).bind(now,oldTid,oldTid));
  statements.push(env.DB.prepare(`DELETE FROM city_invites WHERE target_telegram_id=? OR invited_by=?`).bind(newTid,newTid));

  if(targetDirectory?.id){
    statements.push(env.DB.prepare(`DELETE FROM user_directory WHERE id=?`).bind(targetDirectory.id));
  }else{
    statements.push(env.DB.prepare(`DELETE FROM user_directory WHERE telegram_id=?`).bind(newTid));
  }
  if(targetUser){
    statements.push(env.DB.prepare(`DELETE FROM users WHERE telegram_id=?`).bind(newTid));
  }

  // Transfer the active identity itself.
  statements.push(env.DB.prepare(`UPDATE users SET telegram_id=?,telegram_username=?,mc_nickname=?,status=?,xuid=?,skin_texture_id=? WHERE telegram_id=?`)
    .bind(newTid,username||null,nickname||oldUser.mc_nickname||null,oldUser.status||'verified',xuid||oldUser.xuid||null,skinTextureId||oldUser.skin_texture_id||null,oldTid));

  // ACTIVE relations follow the new account. Historical target rows are preserved.
  statements.push(env.DB.prepare(`UPDATE city_memberships SET telegram_id=? WHERE telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE territory_managers SET telegram_id=? WHERE telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE territory_managers SET granted_by=? WHERE granted_by=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE territories SET requested_by_id=? WHERE requested_by_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE territory_awards SET awarded_by_telegram_id=? WHERE awarded_by_telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE customization_categories SET created_by=? WHERE created_by=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE customization_items SET created_by=? WHERE created_by=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE telegram_award_packs SET added_by_telegram_id=? WHERE added_by_telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE customization_discounts SET updated_by_telegram_id=? WHERE updated_by_telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE inspectors SET added_by=? WHERE added_by=?`).bind(newTid,oldTid));
  if(ensureGlobalSettingsTable){
    statements.push(env.DB.prepare(`UPDATE theme_access_settings SET updated_by=? WHERE updated_by=?`).bind(newTid,oldTid));
    statements.push(env.DB.prepare(`UPDATE global_setting_overrides SET updated_by=? WHERE updated_by=?`).bind(newTid,oldTid));
  }
  statements.push(env.DB.prepare(`UPDATE screenshots SET moderated_by=? WHERE moderated_by=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE user_items SET telegram_id=? WHERE telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE user_currency SET telegram_id=? WHERE telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE financial_operations SET telegram_id=? WHERE telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE bank_transactions SET actor_telegram_id=? WHERE actor_telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE bank_transactions SET target_telegram_id=? WHERE target_telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE bank_transactions SET target_telegram_id=? WHERE target_telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE gem_spend_log SET telegram_id=? WHERE telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE visual_discount_operations SET actor_telegram_id=? WHERE actor_telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE user_preferences SET telegram_id=? WHERE telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE territory_notification_preferences SET telegram_id=? WHERE telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE event_reminders SET telegram_id=? WHERE telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE event_create_requests SET telegram_id=? WHERE telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE territory_approval_sessions SET inspector_chat_id=? WHERE inspector_chat_id=?`).bind(String(newTid),String(oldTid)));
  statements.push(env.DB.prepare(`UPDATE events SET created_by=? WHERE created_by=?`).bind(newTid,oldTid));

  // Ratings are one row per city+Telegram ID. Preserve an old deleted user's
  // historical rating when the destination ID already has one; move the source
  // rating only where the destination has no row.
  statements.push(env.DB.prepare(`
    UPDATE ratings
    SET telegram_id=?
    WHERE telegram_id=?
      AND NOT EXISTS (
        SELECT 1 FROM ratings r2
        WHERE r2.territory_id=ratings.territory_id AND r2.telegram_id=?
      )
  `).bind(newTid,oldTid,newTid));
  statements.push(env.DB.prepare(`
    UPDATE inspector_ratings
    SET telegram_id=?
    WHERE telegram_id=?
      AND NOT EXISTS (
        SELECT 1 FROM inspector_ratings r2
        WHERE r2.territory_id=inspector_ratings.territory_id AND r2.telegram_id=?
      )
  `).bind(newTid,oldTid,newTid));

  statements.push(env.DB.prepare(`UPDATE inspectors SET telegram_id=?,telegram_username=? WHERE telegram_id=?`).bind(newTid,username||null,oldTid));
  statements.push(env.DB.prepare(`UPDATE comments SET telegram_id=?,telegram_username=? WHERE telegram_id=?`).bind(newTid,username||null,oldTid));
  statements.push(env.DB.prepare(`UPDATE screenshots SET telegram_id=?,telegram_username=? WHERE telegram_id=?`).bind(newTid,username||null,oldTid));
  statements.push(env.DB.prepare(`UPDATE territories SET owner_telegram_id=?,owner_telegram_username=?,owner_input=? WHERE owner_telegram_id=?`).bind(newTid,username||null,nickname||oldUser.mc_nickname||null,oldTid));
  statements.push(env.DB.prepare(`UPDATE territories SET requested_by_id=?,requested_by_username=? WHERE requested_by_id=?`).bind(newTid,username||null,oldTid));
  statements.push(env.DB.prepare(`UPDATE city_invites SET target_telegram_id=? WHERE target_telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE city_invites SET invited_by=? WHERE invited_by=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`
    UPDATE comment_replies
    SET telegram_id=?
    WHERE telegram_id=?
      AND NOT EXISTS (
        SELECT 1 FROM comment_replies cr2
        WHERE cr2.comment_id=comment_replies.comment_id AND cr2.telegram_id=?
      )
  `).bind(newTid,oldTid,newTid));
  statements.push(env.DB.prepare(`UPDATE screenshots SET moderated_by=? WHERE moderated_by=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE gem_spend_log SET telegram_id=? WHERE telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE manager_change_requests SET target_telegram_id=? WHERE target_telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE manager_change_requests SET initiator_telegram_id=? WHERE initiator_telegram_id=?`).bind(newTid,oldTid));
  statements.push(env.DB.prepare(`UPDATE manager_change_votes SET voter_telegram_id=? WHERE voter_telegram_id=?`).bind(newTid,oldTid));

  statements.push(env.DB.prepare(`UPDATE user_directory SET telegram_id=?,telegram_username=?,mc_nickname=?,hidden=0,updated_at=? WHERE telegram_id=?`)
    .bind(newTid,username||null,nickname||oldUser.mc_nickname||'',now,oldTid));

  try {
    await env.DB.batch(statements);
  } catch(error) {
    const detail=String(error?.message||error);
    if(/deletion.?lock|account_deletion_locks|account deletion in progress|удалени/i.test(detail)){
      throw new Error('Нельзя изменить Telegram ID: один из аккаунтов находится в процессе удаления');
    }
    throw new Error(`Не удалось безопасно перенести Telegram ID: ${detail}`);
  }
  for(const row of targetVisualCities.results||[]){
    await reconcileTerritoryVisualEquipment(env,row.territory_id).catch(error=>console.error('Equipment reconciliation after Telegram ID rekey:',error));
  }
}

  return {
    rekeyManagedUserId,
    buildStaleDestinationOwnerTransferStatements,
  };
}
