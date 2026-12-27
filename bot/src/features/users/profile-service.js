export function createUserProfileService({
  requireUser,
  ensureWorldTables,
  getRoleByTelegramId,
  json,
  normalizeUsername,
  hideRecruitmentIfContactLost,
  repairOrphanedTerritoryOwnersForUser,
  isValidSkinTextureId,
  syncGeyserSkinForUser,
  skinUrlFromTexture,
} = {}) {
async function syncTelegramUsernameEverywhere(env, telegramUser) {
  const tid=Number(telegramUser?.id||0);
  if(!Number.isSafeInteger(tid)||tid<=0) return null;
  const username=normalizeUsername(telegramUser?.username||'')||null,now=Date.now();
  await env.DB.prepare(`UPDATE users SET telegram_username=? WHERE telegram_id=?`).bind(username,tid).run();
  const updates=[
    env.DB.prepare(`UPDATE user_directory SET telegram_username=?,updated_at=? WHERE telegram_id=?`).bind(username,now,tid),
    env.DB.prepare(`UPDATE inspectors SET telegram_username=? WHERE telegram_id=?`).bind(username,tid),
    env.DB.prepare(`UPDATE comments SET telegram_username=? WHERE telegram_id=?`).bind(username,tid),
    env.DB.prepare(`UPDATE screenshots SET telegram_username=? WHERE telegram_id=?`).bind(username,tid),
    env.DB.prepare(`UPDATE territories SET owner_telegram_username=? WHERE owner_telegram_id=?`).bind(username,tid),
    env.DB.prepare(`UPDATE territories SET requested_by_username=? WHERE requested_by_id=?`).bind(username,tid),
  ];
  await Promise.all(updates.map(statement=>statement.run().catch(()=>null)));
  return username;
}

async function getMe(request, env, ctx = null) {
  const auth = await requireUser(request, env);
  if (auth.error) return auth.error;
  const user = auth.user;
  await ensureWorldTables(env);
  const [role, profileRow] = await Promise.all([
    getRoleByTelegramId(env, user.id, user.username),
    env.DB.prepare(`SELECT telegram_id, telegram_username, mc_nickname, status, xuid, skin_texture_id, skin_checked_at, created_at FROM users WHERE telegram_id = ? LIMIT 1`).bind(Number(user.id)).first(),
  ]);
  const inspectorGeneration = !profileRow && (role === 'inspector' || role === 'main_inspector')
    ? await env.DB.prepare(`SELECT created_at FROM inspectors WHERE telegram_id=? LIMIT 1`).bind(Number(user.id)).first()
    : null;
  const accountCreatedAt = Number(profileRow?.created_at ?? inspectorGeneration?.created_at) || null;
  const accountGeneration = profileRow
    ? `user:${Number(profileRow.created_at)}`
    : inspectorGeneration
      ? `inspector:${Number(inspectorGeneration.created_at)}`
      : role === 'main_inspector'
        ? `main:${Number(user.id)}`
        : null;
  const nextUsername=normalizeUsername(user.username||'');
  let profile=profileRow||null;
  try {
    const previousUsername=normalizeUsername(profileRow?.telegram_username||'');
    // Username updates touch several history tables. Avoid writing to all of them on every login.
    if(profileRow && previousUsername.toLowerCase()!==nextUsername.toLowerCase()) {
      if(previousUsername) {
        const contactRows=await env.DB.prepare(`SELECT territory_id FROM recruitment WHERE enabled=1 AND contact_username IS NOT NULL AND lower(replace(contact_username,'@',''))=lower(?)`).bind(previousUsername.replace(/^@/,'')).all();
        await Promise.all((contactRows.results||[]).map(row=>hideRecruitmentIfContactLost(env,row.territory_id,Number(user.id),previousUsername).catch(()=>null)));
      }
      await syncTelegramUsernameEverywhere(env,user);
      profile={...profileRow,telegram_username:nextUsername||null};
    }
  } catch (error) {
    console.error(JSON.stringify({event:'telegram_username_sync_failed',code:'USERNAME_SYNC_FAILED'}));
  }

  // Skin resolution calls several external APIs and can take seconds when providers
  // are slow or rate-limited. Never make profile/nickname loading wait for them:
  // persist the result in the background and let the existing profile refresh read it.
  if(profile?.status==='verified' && profile?.mc_nickname) {
    const repairTask=repairOrphanedTerritoryOwnersForUser(env,Number(user.id),profile.mc_nickname).catch(()=>null);
    const hasTexture=isValidSkinTextureId(profile.skin_texture_id);
    const refreshInterval=hasTexture?6*60*60*1000:30*60*1000;
    const skinCheckDue=!Number(profile.skin_checked_at||0)||Date.now()-Number(profile.skin_checked_at||0)>=refreshInterval;
    if(skinCheckDue) {
      const skinRefreshTask=syncGeyserSkinForUser(
        env,Number(user.id),profile.mc_nickname,profile.xuid,profile.skin_texture_id,false,profile.skin_checked_at
      ).catch(error=>{
        console.error('Skin refresh on profile read failed:',String(error));
        return null;
      });
      if(ctx && typeof ctx.waitUntil==='function') ctx.waitUntil(skinRefreshTask);
      else await skinRefreshTask;
    }
    if(ctx && typeof ctx.waitUntil==='function') ctx.waitUntil(repairTask);
    else await repairTask;
  }

  const [founderRows,managerRows,residentRows]=await Promise.all([
    env.DB.prepare(`SELECT id,name FROM territories WHERE owner_telegram_id=? AND status='approved' ORDER BY created_at ASC`).bind(Number(user.id)).all(),
    env.DB.prepare(`SELECT t.id,t.name FROM territory_managers tm JOIN territories t ON t.id=tm.territory_id WHERE tm.telegram_id=? AND t.status='approved' ORDER BY t.created_at ASC`).bind(Number(user.id)).all(),
    env.DB.prepare(`SELECT t.id,t.name FROM city_memberships cm JOIN territories t ON t.id=cm.territory_id WHERE cm.telegram_id=? AND t.status='approved' ORDER BY t.created_at ASC`).bind(Number(user.id)).all(),
  ]);
  const citiesMap=new Map();
  for(const c of founderRows.results||[])citiesMap.set(c.id,{...c,role:'founder'});
  for(const c of managerRows.results||[])citiesMap.set(c.id,{...c,role:'founder'});
  for(const c of residentRows.results||[])if(!citiesMap.has(c.id))citiesMap.set(c.id,{...c,role:'resident'});
  const cities=[...citiesMap.values()];
  if(profile) profile={...profile,skin_url:skinUrlFromTexture(profile.skin_texture_id,profile.mc_nickname)};
  return json({ok:true,city:cities[0]||null,cities,user:{id:user.id,username:user.username||null,first_name:user.first_name||null,last_name:user.last_name||null},role,accountCreatedAt,accountGeneration,profile:profile||null});
}

  return { syncTelegramUsernameEverywhere, getMe };
}
