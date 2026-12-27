export function createAccountCleanupService({
  ensureWorldTables,
  ensureManagerChangeTables,
  ensureApprovalSessionsTable,
  ensureUserPreferenceTables,
  ensureEventsTables,
  ensureGlobalSettingsTable,
  hideRecruitmentIfContactLost,
  reconcileTerritoryVisualEquipment,
} = {}) {
async function completeRequiredAccountCleanup(env,telegramId,affectedVisualCities=[]) {
  const tid=Number(telegramId);
  await ensureManagerChangeTables(env);
  if(ensureGlobalSettingsTable) await ensureGlobalSettingsTable(env);
  // Remove account-owned workflow and idempotency records instead of retaining
  // cancelled rows that no longer serve an active account.
  await env.DB.prepare(`DELETE FROM manager_change_votes WHERE request_id IN
    (SELECT id FROM manager_change_requests WHERE target_telegram_id=? OR initiator_telegram_id=?)`).bind(tid,tid).run();
  await env.DB.prepare(`DELETE FROM manager_change_votes WHERE voter_telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`DELETE FROM manager_change_requests WHERE target_telegram_id=? OR initiator_telegram_id=?`).bind(tid,tid).run();
  await env.DB.prepare(`DELETE FROM territory_approval_sessions WHERE inspector_chat_id=?`).bind(String(tid)).run();
  await env.DB.prepare(`UPDATE inspectors SET added_by=NULL WHERE added_by=?`).bind(tid).run();
  await env.DB.prepare(`DELETE FROM inspectors WHERE telegram_id=?`).bind(tid).run();
  // Detach audit metadata on shared records without deleting the shared records themselves.
  await env.DB.prepare(`UPDATE territory_managers SET granted_by=0 WHERE granted_by=?`).bind(tid).run();
  await env.DB.prepare(`UPDATE territories SET requested_by_id=0 WHERE requested_by_id=?`).bind(tid).run();
  await env.DB.prepare(`UPDATE territory_awards SET awarded_by_telegram_id=0 WHERE awarded_by_telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`UPDATE customization_categories SET created_by=0 WHERE created_by=?`).bind(tid).run();
  await env.DB.prepare(`UPDATE customization_items SET created_by=0 WHERE created_by=?`).bind(tid).run();
  await env.DB.prepare(`UPDATE telegram_award_packs SET added_by_telegram_id=0 WHERE added_by_telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`UPDATE customization_discounts SET updated_by_telegram_id=NULL WHERE updated_by_telegram_id=?`).bind(tid).run();
  if(ensureGlobalSettingsTable){
    await env.DB.prepare(`UPDATE theme_access_settings SET updated_by=0 WHERE updated_by=?`).bind(tid).run();
    await env.DB.prepare(`UPDATE global_setting_overrides SET updated_by=0 WHERE updated_by=?`).bind(tid).run();
  }
  await env.DB.prepare(`DELETE FROM user_items WHERE telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`DELETE FROM user_currency WHERE telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`DELETE FROM financial_operations WHERE telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`DELETE FROM bank_transactions WHERE actor_telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`UPDATE bank_transactions SET target_telegram_id=NULL,target_query='' WHERE target_telegram_id=? AND actor_telegram_id<>?`).bind(tid,tid).run();
  await env.DB.prepare(`DELETE FROM gem_spend_log WHERE telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`DELETE FROM visual_discount_operations WHERE actor_telegram_id=?`).bind(tid).run();
  // Authored material is account-owned data: remove replies authored by this
  // account and all replies under comments authored by it, then remove the parents.
  await env.DB.prepare(`DELETE FROM comment_replies WHERE telegram_id=?
    OR comment_id IN (SELECT id FROM comments WHERE telegram_id=?)`).bind(tid,tid).run();
  await env.DB.prepare(`DELETE FROM comments WHERE telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`DELETE FROM screenshots WHERE telegram_id=?`).bind(tid).run();
  // Keep the remaining screenshots, but detach moderation attribution from the deleted account.
  await env.DB.prepare(`UPDATE screenshots SET moderated_by=0 WHERE moderated_by=?`).bind(tid).run();
  // Ratings are derived contributions; deleting them automatically updates score aggregates.
  await env.DB.prepare(`DELETE FROM ratings WHERE telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`DELETE FROM inspector_ratings WHERE telegram_id=?`).bind(tid).run();
  for(const row of affectedVisualCities||[]) await reconcileTerritoryVisualEquipment(env,row.territory_id);
}

async function transferTerritoryOwnerAfterAccountRemoval(env,territoryId,oldTelegramId) {
  const oldTid=Number(oldTelegramId);
  const eligibleManager=`SELECT tm.telegram_id FROM territory_managers tm
    JOIN users u ON u.telegram_id=tm.telegram_id AND u.status='verified'
    WHERE tm.territory_id=territories.id AND tm.telegram_id<>?
      AND trim(COALESCE(u.mc_nickname,''))<>''
      AND NOT EXISTS(SELECT 1 FROM account_deletion_locks dl WHERE dl.telegram_id=tm.telegram_id)
    ORDER BY tm.granted_at ASC,tm.telegram_id ASC LIMIT 1`;
  const transfer=await env.DB.prepare(`UPDATE territories SET
    owner_telegram_id=(${eligibleManager}),
    owner_telegram_username=COALESCE((SELECT u.telegram_username FROM territory_managers tm
      JOIN users u ON u.telegram_id=tm.telegram_id AND u.status='verified'
      WHERE tm.territory_id=territories.id AND tm.telegram_id<>?
        AND trim(COALESCE(u.mc_nickname,''))<>''
        AND NOT EXISTS(SELECT 1 FROM account_deletion_locks dl WHERE dl.telegram_id=tm.telegram_id)
      ORDER BY tm.granted_at ASC,tm.telegram_id ASC LIMIT 1),''),
    owner_input=COALESCE((SELECT u.mc_nickname FROM territory_managers tm
      JOIN users u ON u.telegram_id=tm.telegram_id AND u.status='verified'
      WHERE tm.territory_id=territories.id AND tm.telegram_id<>?
        AND trim(COALESCE(u.mc_nickname,''))<>''
        AND NOT EXISTS(SELECT 1 FROM account_deletion_locks dl WHERE dl.telegram_id=tm.telegram_id)
      ORDER BY tm.granted_at ASC,tm.telegram_id ASC LIMIT 1),'')
    WHERE id=? AND status='approved' AND owner_telegram_id=?
    RETURNING owner_telegram_id`)
    .bind(oldTid,oldTid,oldTid,territoryId,oldTid).first();

  // A territory may legitimately become unowned when its founder is removed and
  // there is no eligible manager to inherit it. Empty owner_input prevents the
  // delayed-claim flow from assigning it automatically; only an inspector can
  // appoint the next owner. The NOT NULL owner_input contract is preserved.
  if(!transfer||!transfer.owner_telegram_id)return;
  const newOwnerId=Number(transfer.owner_telegram_id);
  await env.DB.prepare(`DELETE FROM territory_managers WHERE territory_id=? AND telegram_id=?
    AND EXISTS(SELECT 1 FROM territories WHERE id=? AND owner_telegram_id=?)`)
    .bind(territoryId,newOwnerId,territoryId,newOwnerId).run();
}

async function removeAccountUserContent(env,telegramId) {
  const tid=Number(telegramId);
  if(!Number.isSafeInteger(tid)||tid<=0)throw new Error('Некорректный Telegram ID для удаления пользовательских материалов');
  await env.DB.prepare(`DELETE FROM comment_replies WHERE telegram_id=?
    OR comment_id IN (SELECT id FROM comments WHERE telegram_id=?)`).bind(tid,tid).run();
  await env.DB.prepare(`DELETE FROM comments WHERE telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`DELETE FROM screenshots WHERE telegram_id=?`).bind(tid).run();
  await env.DB.prepare(`UPDATE screenshots SET moderated_by=0 WHERE moderated_by=?`).bind(tid).run();
}

async function removeManagedUserRelations(env, telegramId) {
  const tid=Number(telegramId); if(!Number.isSafeInteger(tid)||tid<=0)return;
  const stage=async(name,operation)=>{
    try{return await operation()}
    catch(error){throw new Error(`account_cleanup_stage:${name}: ${String(error?.message||error)}`)}
  };
  await stage('initialize_personal_tables',async()=>{
    await ensureUserPreferenceTables(env);
    await ensureEventsTables(env);
    if(ensureApprovalSessionsTable) await ensureApprovalSessionsTable(env);
  });
  const affectedVisualCities=await stage('read_affected_territories',()=>env.DB.prepare(`
    SELECT territory_id FROM city_memberships WHERE telegram_id=?
    UNION SELECT territory_id FROM territory_managers WHERE telegram_id=?
    UNION SELECT id AS territory_id FROM territories WHERE owner_telegram_id=? AND status='approved'
    UNION SELECT territory_id FROM city_customization WHERE marker_item_id IN (SELECT item_id FROM user_items WHERE telegram_id=?)
  `).bind(tid,tid,tid,tid).all());
  const actor=await stage('read_account_identity',()=>env.DB.prepare(`SELECT telegram_username,mc_nickname FROM users WHERE telegram_id=? LIMIT 1`).bind(tid).first());
  const directoryActor=await stage('read_directory_identity',()=>env.DB.prepare(`SELECT telegram_username,mc_nickname FROM user_directory WHERE telegram_id=? LIMIT 1`).bind(tid).first());
  const oldUsername=actor?.telegram_username||directoryActor?.telegram_username||'';
  const oldNickname=actor?.mc_nickname||directoryActor?.mc_nickname||null;
  await stage('remove_pre_registration',()=>env.DB.prepare(`DELETE FROM pre_registered_users WHERE (?<>'' AND lower(telegram_username)=lower(?)) OR (?<>'' AND lower(mc_nickname)=lower(?))`).bind(oldUsername,oldUsername,oldNickname||'',oldNickname||'').run());
  await stage('remove_user_content',()=>removeAccountUserContent(env,tid));
  // Keep the event payload, but detach its creator from the deleted Telegram account.
  // Telegram IDs are positive; 0 is a non-account sentinel and cannot grant creator controls.
  await stage('detach_event_creator',()=>env.DB.prepare(`UPDATE events SET created_by=0 WHERE created_by=?`).bind(tid).run());

  const owned=await stage('read_owned_territories',()=>env.DB.prepare(`SELECT id,name FROM territories WHERE owner_telegram_id=? AND status='approved'`).bind(tid).all());
  for(const territory of owned.results||[]){
    await stage('hide_owned_territory_recruitment',()=>hideRecruitmentIfContactLost(env,territory.id,tid,oldUsername));
    await stage('transfer_territory_ownership',()=>transferTerritoryOwnerAfterAccountRemoval(env,territory.id,tid));
  }
  const managerCities=await stage('read_managed_territories',()=>env.DB.prepare(`SELECT territory_id FROM territory_managers WHERE telegram_id=?`).bind(tid).all());
  for(const row of managerCities.results||[])await stage('hide_managed_territory_recruitment',()=>hideRecruitmentIfContactLost(env,row.territory_id,tid,oldUsername));
  await stage('remove_territory_managers',()=>env.DB.prepare(`DELETE FROM territory_managers WHERE telegram_id=?`).bind(tid).run());
  await stage('remove_city_memberships',()=>env.DB.prepare(`DELETE FROM city_memberships WHERE telegram_id=?`).bind(tid).run());
  await stage('remove_city_invites',()=>env.DB.prepare(`DELETE FROM city_invites
    WHERE target_telegram_id=? OR invited_by=? OR (target_telegram_id IS NULL AND ?<>'' AND lower(target_nickname)=lower(?))`).bind(tid,tid,oldNickname||'',oldNickname||'').run());
  await stage('remove_user_preferences',()=>env.DB.prepare(`DELETE FROM user_preferences WHERE telegram_id=?`).bind(tid).run());
  await stage('remove_territory_notification_preferences',()=>env.DB.prepare(`DELETE FROM territory_notification_preferences WHERE telegram_id=?`).bind(tid).run());
  await stage('remove_event_reminders',()=>env.DB.prepare(`DELETE FROM event_reminders WHERE telegram_id=?`).bind(tid).run());
  await stage('remove_event_create_requests',()=>env.DB.prepare(`DELETE FROM event_create_requests WHERE telegram_id=?`).bind(tid).run());
  await stage('complete_required_cleanup',()=>completeRequiredAccountCleanup(env,tid,affectedVisualCities.results||[]));
}

  return {
    completeRequiredAccountCleanup,
    transferTerritoryOwnerAfterAccountRemoval,
    removeAccountUserContent,
    removeManagedUserRelations,
  };
}
