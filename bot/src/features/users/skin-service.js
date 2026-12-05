const SKIN_LOOKUP_TIMEOUT_MS = 12_000;

function createSkinLookupSignal() {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(SKIN_LOOKUP_TIMEOUT_MS)
    : undefined;
}

async function fetchGeyserJson(url, stage, signal) {
  try {
    const response = await fetch(url, { headers: { Accept:'application/json' }, ...(signal ? { signal } : {}) });
    if (!response.ok) {
      console.warn(JSON.stringify({event:'geyser_skin_lookup_failed',host:new URL(url).host,status:response.status}));
      return null;
    }
    const payload = await response.json();
    const hasXuid = Boolean(String(payload?.xuid || '').trim());
    const hasTexture = isValidSkinTextureId(payload?.texture_id);
    console.info(JSON.stringify({
      event:'geyser_skin_lookup_response',
      host:new URL(url).host,
      stage,
      status:response.status,
      has_xuid:hasXuid,
      has_texture:hasTexture,
    }));
    if (stage === 'xuid' && !hasXuid) {
      console.warn(JSON.stringify({event:'geyser_xuid_lookup_missing_xuid',host:new URL(url).host,status:response.status}));
    }
    if (stage === 'skin' && !hasTexture) {
      console.warn(JSON.stringify({event:'geyser_skin_lookup_missing_texture',host:new URL(url).host,status:response.status}));
    }
    return payload;
  } catch (error) {
    console.error(JSON.stringify({event:'geyser_skin_lookup_error',host:new URL(url).host,error_name:String(error?.name||'Error')}));
    return null;
  }
}

export function isValidSkinTextureId(value) {
  return /^[0-9a-f]{32,64}$/i.test(String(value || '').trim());
}

export function isValidJavaNickname(value) {
  return /^[A-Za-z0-9_]{1,16}$/.test(String(value || '').trim());
}

function textureIdFromUrl(value) {
  try {
    const url=new URL(String(value||''));
    if(!['http:','https:'].includes(url.protocol)||url.hostname!=='textures.minecraft.net') return null;
    const prefix='/texture/';
    if(!url.pathname.startsWith(prefix)) return null;
    const textureId=url.pathname.slice(prefix.length);
    return isValidSkinTextureId(textureId)?textureId:null;
  } catch {
    return null;
  }
}

async function lookupPlayerDbJavaSkinTexture(name, signal) {
  const url=`https://playerdb.co/api/player/minecraft/${encodeURIComponent(name)}`;
  try {
    const response=await fetch(url,{
      headers:{
        Accept:'application/json',
        'User-Agent':'Voxygen Minecraft skin lookup',
      },
      ...(signal ? { signal } : {}),
    });
    if(!response.ok) {
      console.warn(JSON.stringify({event:'java_skin_playerdb_lookup_failed',status:response.status}));
      return null;
    }
    const payload=await response.json();
    const player=payload?.code==='player.found'&&payload?.success===true?payload?.data?.player:null;
    let textureId=textureIdFromUrl(player?.skin_texture);
    if(!textureId&&Array.isArray(player?.properties)) {
      const property=player.properties.find(item=>item?.name==='textures'&&item?.value);
      if(property) {
        try {
          const decoded=JSON.parse(atob(String(property.value)));
          textureId=textureIdFromUrl(decoded?.textures?.SKIN?.url);
        } catch {}
      }
    }
    if(!textureId) {
      console.warn(JSON.stringify({
        event:'java_skin_playerdb_missing_valid_skin',
        player_found:Boolean(player),
        has_skin_texture:Boolean(player?.skin_texture),
      }));
      return null;
    }
    console.info(JSON.stringify({event:'java_skin_playerdb_lookup_success',status:response.status,has_texture:true}));
    return textureId;
  } catch(error) {
    console.error(JSON.stringify({event:'java_skin_playerdb_lookup_error',error_name:String(error?.name||'Error')}));
    return null;
  }
}

async function lookupAshconJavaSkinTexture(name, signal) {
  const url=`https://api.ashcon.app/mojang/v2/user/${encodeURIComponent(name)}`;
  try {
    const response=await fetch(url,{headers:{Accept:'application/json'},...(signal?{signal}:{})});
    if(!response.ok) {
      console.warn(JSON.stringify({event:'java_skin_ashcon_lookup_failed',status:response.status}));
      return null;
    }
    const profile=await response.json();
    const skinUrl=String(profile?.textures?.skin?.url||'');
    const match=skinUrl.match(/textures\.minecraft\.net\/texture\/([0-9a-f]{32,64})/i);
    if(!match||!isValidSkinTextureId(match[1])) {
      console.warn(JSON.stringify({event:'java_skin_ashcon_missing_valid_skin',has_skin_url:Boolean(skinUrl)}));
      return null;
    }
    console.info(JSON.stringify({event:'java_skin_ashcon_lookup_success',status:response.status,has_texture:true}));
    return match[1];
  } catch(error) {
    console.error(JSON.stringify({event:'java_skin_ashcon_lookup_error',error_name:String(error?.name||'Error')}));
    return null;
  }
}


async function lookupMcProfilesJavaSkinTexture(name, signal) {
  const url=`https://mcprofiles.me/api/player/${encodeURIComponent(name)}`;
  try {
    const response=await fetch(url,{
      headers:{
        Accept:'application/json',
        'User-Agent':'Voxygen Minecraft skin lookup',
      },
      ...(signal ? { signal } : {}),
    });
    if(!response.ok) {
      console.warn(JSON.stringify({event:'java_skin_mcprofiles_lookup_failed',status:response.status}));
      return null;
    }
    const payload=await response.json();
    const profile=payload?.kind==='profile'||payload?.kind==='archiveFallback'?payload?.data:null;
    const returnedName=String(profile?.username||'').trim();
    const nameMatches=Boolean(returnedName)&&returnedName.toLowerCase()===name.toLowerCase();
    const textureId=textureIdFromUrl(profile?.textures?.skinUrl)
      || (isValidSkinTextureId(profile?.textureHash)?String(profile.textureHash).trim():null);
    if(!profile||!nameMatches||!textureId) {
      console.warn(JSON.stringify({
        event:'java_skin_mcprofiles_missing_valid_skin',
        kind:String(payload?.kind||'unknown'),
        name_matches:nameMatches,
        has_skin_url:Boolean(profile?.textures?.skinUrl),
        has_texture_hash:isValidSkinTextureId(profile?.textureHash),
      }));
      return null;
    }
    console.info(JSON.stringify({
      event:'java_skin_mcprofiles_lookup_success',
      kind:payload.kind,
      authoritative:profile?.texturesFrom?.authoritative===true,
      has_texture:true,
    }));
    return textureId;
  } catch(error) {
    console.error(JSON.stringify({event:'java_skin_mcprofiles_lookup_error',error_name:String(error?.name||'Error')}));
    return null;
  }
}

export async function lookupJavaSkinTexture(nickname, signal = createSkinLookupSignal()) {
  const name=String(nickname||'').trim();
  if(!isValidJavaNickname(name)) return null;

  // Try official Minecraft name endpoints first. A 404 is treated as a
  // definitive missing profile; the independent provider is only a fallback
  // when the official endpoints are unavailable or return unusable responses.
  const endpoints=[
    `https://api.minecraftservices.com/minecraft/profile/lookup/name/${encodeURIComponent(name)}`,
    `https://api.mojang.com/minecraft/profile/lookup/name/${encodeURIComponent(name)}`,
    `https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(name)}`,
  ];
  const attempts=[];
  let uuid=null;
  for(const url of endpoints) {
    const host=new URL(url).host;
    try {
      const response=await fetch(url,{headers:{Accept:'application/json'},...(signal?{signal}:{})});
      if(!response.ok) {
        attempts.push({host,status:response.status,outcome:'http_error'});
        continue;
      }
      const profile=await response.json();
      const id=String(profile?.id||'').replace(/-/g,'');
      if(/^[0-9a-f]{32}$/i.test(id)){
        uuid=id;
        break;
      }
      attempts.push({host,status:response.status,outcome:'invalid_profile'});
    } catch(error) {
      attempts.push({host,outcome:'request_or_json_error'});
    }
  }
  if(!uuid) {
    const definitiveNotFound=attempts.length===endpoints.length&&attempts.every(attempt=>attempt.status===404);
    let playerdbAttempted=false;
    let ashconAttempted=false;
    let mcprofilesAttempted=false;
    if(!definitiveNotFound) {
      // PlayerDB returns the cached Java profile and skin texture in one response,
      // avoiding a second request to Mojang's session server after name resolution.
      playerdbAttempted=true;
      const playerDbTexture=await lookupPlayerDbJavaSkinTexture(name,signal);
      if(playerDbTexture) return playerDbTexture;

      // Keep Ashcon as a secondary independent provider if PlayerDB is unavailable.
      ashconAttempted=true;
      const fallbackTexture=await lookupAshconJavaSkinTexture(name,signal);
      if(fallbackTexture) return fallbackTexture;
    }

    // MCProfiles can serve a clearly labelled archived copy even when Mojang
    // confirms that the current name has no profile. Keep it last and validate
    // the returned username and texture exactly as for transient-failure cases.
    mcprofilesAttempted=true;
    const mcProfilesTexture=await lookupMcProfilesJavaSkinTexture(name,signal);
    if(mcProfilesTexture) return mcProfilesTexture;
    console.warn(JSON.stringify({
      event:'java_skin_name_lookup_exhausted',
      attempts,
      playerdb_attempted:playerdbAttempted,
      ashcon_attempted:ashconAttempted,
      mcprofiles_attempted:mcprofilesAttempted,
    }));
    return null;
  }

  try {
    const response=await fetch(`https://sessionserver.mojang.com/session/minecraft/profile/${uuid}`,{headers:{Accept:'application/json'},...(signal?{signal}:{})});
    if(!response.ok) {
      console.warn(JSON.stringify({event:'java_skin_session_lookup_failed',status:response.status,code:'JAVA_SESSION_LOOKUP_FAILED'}));
      return null;
    }
    const session=await response.json();
    const properties=Array.isArray(session?.properties)?session.properties:[];
    const property=properties.find(item=>item?.name==='textures'&&item?.value);
    if(!property) {
      console.warn(JSON.stringify({event:'java_skin_session_missing_textures',property_count:properties.length}));
      return null;
    }
    const payload=JSON.parse(atob(String(property.value)));
    const skinUrl=String(payload?.textures?.SKIN?.url||'');
    const match=skinUrl.match(/textures\.minecraft\.net\/texture\/([0-9a-f]{32,64})/i);
    if(!match||!isValidSkinTextureId(match[1])) {
      console.warn(JSON.stringify({event:'java_skin_session_missing_valid_skin',has_skin_url:Boolean(skinUrl)}));
      return null;
    }
    return match[1];
  } catch(error) {
    console.error(JSON.stringify({event:'java_skin_texture_lookup_failed',code:'JAVA_TEXTURE_LOOKUP_FAILED',error_name:String(error?.name||'Error')}));
    return null;
  }
}
export async function syncGeyserSkinForUser(env, telegramId, nickname, existingXuid=null, existingTextureId=null, force=false, existingCheckedAt=null) {
  const tid=Number(telegramId||0), gamertag=String(nickname||'').trim();
  if(!tid || !gamertag) return null;
  let xuid=String(existingXuid||'').trim()||null;
  const cachedCandidate=String(existingTextureId||'').trim();
  const cachedTexture=isValidSkinTextureId(cachedCandidate)?cachedCandidate:null;
  const lastCheckedAt=Number(existingCheckedAt||0);
  const skinRefreshDue=!lastCheckedAt || Date.now()-lastCheckedAt >= 6*60*60*1000;
  if(cachedTexture && !force && !skinRefreshDue){
    return {xuid,skin_texture_id:cachedTexture,skin_url:skinUrlFromTexture(cachedTexture,gamertag)};
  }
  // Bedrock/Xbox identity is the primary source: resolve XUID, then ask GeyserMC
  // for that XUID's skin. If Geyser has no usable texture, fall back to Java by nickname.
  let textureId=null;
  const signal=createSkinLookupSignal();
  if(!xuid){
    const x=await fetchGeyserJson(`https://api.geysermc.org/v2/xbox/xuid/${encodeURIComponent(gamertag)}`, 'xuid', signal);
    xuid=String(x?.xuid||'').trim()||null;
  }
  if(xuid){
    const skin=await fetchGeyserJson(`https://api.geysermc.org/v2/skin/${encodeURIComponent(xuid)}`, 'skin', signal);
    textureId=isValidSkinTextureId(skin?.texture_id)?String(skin.texture_id).trim():null;
  }
  if(!textureId && isValidJavaNickname(gamertag)) textureId=await lookupJavaSkinTexture(gamertag,signal);
  // A transient upstream error must not erase a previously resolved skin.
  // An unresolved name stays without an avatar instead of getting a false Steve face.
  const finalTextureId=textureId||cachedTexture;
  const checkedAt=Date.now();
  await env.DB.prepare(`UPDATE users SET xuid=?,skin_texture_id=?,skin_checked_at=? WHERE telegram_id=?`).bind(xuid,finalTextureId,checkedAt,tid).run();
  return {xuid,skin_texture_id:finalTextureId,skin_url:skinUrlFromTexture(finalTextureId),skin_checked_at:checkedAt};
}

export function skinUrlFromTexture(textureId){
  const id=String(textureId||'').trim();
  // Never ask the avatar renderer to resolve a nickname. Unknown or Bedrock-only
  // names can be mistaken for a Java profile and rendered as Steve. Only a texture
  // ID resolved by GeyserMC or Mojang is safe to display.
  if(isValidSkinTextureId(id)) return `https://mc-heads.net/avatar/${encodeURIComponent(id)}/128.png`;
  return null;
}
