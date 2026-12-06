/**
 * Read and assemble the public territory list and territory detail payloads.
 *
 * The Worker retains HTTP dispatch. Runtime, authorization, schema setup,
 * coordinate parsing and visual helpers are injected to preserve the existing
 * request lifecycle and keep this service independently testable.
 */
export function createTerritoryReadService({
  ensureRecruitmentTable,
  ensureWorldTables,
  getCurrentUser,
  getRoleByTelegramId,
  json,
  parseRequestCoords,
  skinUrlFromTexture,
  visualHasTag,
  worldCoordinateToPercent,
} = {}) {
  async function getTerritories(request, env) {
      const startedAt = Date.now();
    let phaseStarted = startedAt;
    const timings = [];
    const markTiming = label => {
      const now = Date.now();
      timings.push(`${label};dur=${Math.max(0, now - phaseStarted)}`);
      phaseStarted = now;
    };
    const requestUrl = new URL(request.url);
    const detailId = String(requestUrl.searchParams.get('detail') || '').trim();
    const summaryMode = !detailId && requestUrl.searchParams.get('view') === 'summary';
    try {
      await Promise.all([ensureRecruitmentTable(env), ensureWorldTables(env)]);
      markTiming('schema');
  
      const territorySql = `
        SELECT t.*,
          r.description AS recruitment_description,
          COALESCE(r.enabled,0) AS recruitment_enabled,
          CASE WHEN COALESCE(r.enabled,0)=1 THEN r.contact_username ELSE NULL END AS recruitment_contact_username,
          cc.marker_item_id,
          mi.name AS marker_name,
          mi.id AS marker_source_item_id,
          mi.categories_text AS marker_categories_text,
          mi.government_marker AS marker_government_marker,
          mic.name AS marker_category_name,
          cc.banner_color,
          cc.banner_gradient,
          ou.mc_nickname AS owner_mc_nickname,
          ou.xuid AS owner_xuid,
          ou.skin_texture_id AS owner_skin_texture_id
        FROM territories t
        LEFT JOIN recruitment r ON r.territory_id=t.id
        LEFT JOIN city_customization cc ON cc.territory_id=t.id
        LEFT JOIN customization_items mi ON mi.id=cc.marker_item_id AND mi.active=1
        LEFT JOIN customization_categories mic ON mic.id=mi.category_id
        LEFT JOIN users ou ON ou.telegram_id=t.owner_telegram_id
        WHERE t.status='approved' ${detailId ? 'AND t.id=?' : ''}
        ORDER BY t.created_at DESC
      `;
      const result = detailId
        ? await env.DB.prepare(territorySql).bind(detailId).all()
        : await env.DB.prepare(territorySql).all();
      markTiming('territories');
  
      // A GET must be read-only. Previously every invalid/missing marker could launch
      // several inventory queries and writes for each territory on every refresh.
      for (const row of result.results || []) {
        const isGovernment = Number(row.is_government || 0) === 1;
        const markerTypeMatches = row.marker_item_id && (isGovernment
          ? Number(row.marker_government_marker || 0) === 1
          : Number(row.marker_government_marker || 0) !== 1);
        const selectedMarkerLooksValid = Boolean(markerTypeMatches) && visualHasTag({
          category_name: row.marker_category_name,
          categories_text: row.marker_categories_text,
        }, 'метка');
        if (!selectedMarkerLooksValid) {
          row.marker_item_id = null;
          row.marker_name = null;
          row.marker_image = null;
          row.marker_categories_text = null;
          row.marker_category_name = null;
          row.marker_government_marker = 0;
        }
      }
      markTiming('marker-checks');
  
      const partialFailures = [];
      const safeAll = async (component, sql, binds=[]) => {
        try {
          const statement = env.DB.prepare(sql);
          return await (binds.length ? statement.bind(...binds).all() : statement.all());
        } catch (error) {
          partialFailures.push(component);
          console.error(JSON.stringify({ event: "territories_optional_read_failed", component, code: "D1_OPTIONAL_READ_FAILED" }));
          return { results: [] };
        }
      };
      const scopedBind = detailId ? [detailId] : [];
      const memberSql = summaryMode
        ? `SELECT cm.territory_id,cm.telegram_id FROM city_memberships cm WHERE cm.territory_id IN (SELECT id FROM territories WHERE status='approved') ORDER BY cm.joined_at ASC`
        : `SELECT cm.territory_id,cm.telegram_id,u.mc_nickname,u.telegram_username,u.xuid,u.skin_texture_id FROM city_memberships cm LEFT JOIN users u ON u.telegram_id=cm.telegram_id WHERE 1=1${detailId ? ' AND cm.territory_id=?' : ''} ORDER BY cm.joined_at ASC`;
      const managerSql = summaryMode
        ? `SELECT tm.territory_id,tm.telegram_id FROM territory_managers tm WHERE tm.territory_id IN (SELECT id FROM territories WHERE status='approved') ORDER BY tm.granted_at ASC`
        : `SELECT tm.territory_id,tm.telegram_id,u.mc_nickname,u.telegram_username,u.xuid,u.skin_texture_id FROM territory_managers tm LEFT JOIN users u ON u.telegram_id=tm.telegram_id WHERE 1=1${detailId ? ' AND tm.territory_id=?' : ''} ORDER BY tm.granted_at ASC`;
      const commentsPromise = summaryMode
        ? Promise.resolve({ results: [] })
        : safeAll("comments", `SELECT c.id,c.territory_id,c.telegram_id,c.telegram_username,COALESCE(c.author_mc_nickname,u.mc_nickname) AS mc_nickname,u.xuid,u.skin_texture_id,c.text,c.role,c.created_at,cr.text AS reply_text FROM comments c LEFT JOIN users u ON u.telegram_id=c.telegram_id LEFT JOIN comment_replies cr ON cr.comment_id=c.id ${detailId ? 'WHERE c.territory_id=?' : ''} ORDER BY CASE WHEN c.role IN ('inspector','main_inspector') THEN 0 ELSE 1 END,c.created_at DESC`, scopedBind);
      const screensPromise = summaryMode
        ? Promise.resolve({ results: [] })
        : safeAll("screenshots", `SELECT s.id,s.territory_id,s.telegram_id,s.telegram_username,s.author_mc_nickname,s.status,s.created_at,COALESCE(s.author_mc_nickname,u.mc_nickname) AS mc_nickname,u.xuid,u.skin_texture_id FROM screenshots s LEFT JOIN users u ON u.telegram_id=s.telegram_id WHERE s.status='approved'${detailId ? ' AND s.territory_id=?' : ''} ORDER BY s.created_at DESC`, scopedBind);
      const awardsPromise = summaryMode
        ? Promise.resolve({ results: [] })
        : safeAll("territory_awards", `SELECT id,territory_id,name,emoji,awarded_by_telegram_id,awarded_at,slot_index,sticker_format,sticker_thumbnail_file_id,sticker_set_name FROM territory_awards WHERE slot_index IS NOT NULL AND territory_id IN (SELECT id FROM territories WHERE status='approved')${detailId ? ' AND territory_id=?' : ''} ORDER BY territory_id ASC,slot_index ASC`, scopedBind);
      // Aggregate ratings in D1 rather than transferring every historical rating to the Worker.
      // The calculation exactly preserves the existing weighting: top 5 community / top 2 inspector
      // ratings are averaged separately from older ratings, then combined 50/50 when history exists.
      const ratingSummarySql = (table, recentLimit, includeRole) => `
        WITH ranked AS (
          SELECT territory_id,
            (COALESCE(integrity,0)+COALESCE(comfort,0)+COALESCE(atmosphere,0)+COALESCE(detail,0))*0.5 AS score,
            ${includeRole ? "CASE WHEN COALESCE(role,'user')='resident' THEN (1.0/3.0) ELSE 1.0 END" : '1.0'} AS weight,
            ROW_NUMBER() OVER (PARTITION BY territory_id ORDER BY created_at DESC,id DESC) AS rn,
            COUNT(*) OVER (PARTITION BY territory_id) AS total_count
          FROM ${table}${detailId ? ' WHERE territory_id=?' : ''}
        ), aggregated AS (
          SELECT territory_id,
            SUM(CASE WHEN rn<=${recentLimit} THEN score*weight ELSE 0 END) AS recent_sum,
            SUM(CASE WHEN rn<=${recentLimit} THEN weight ELSE 0 END) AS recent_weight,
            SUM(CASE WHEN rn>${recentLimit} THEN score*weight ELSE 0 END) AS old_sum,
            SUM(CASE WHEN rn>${recentLimit} THEN weight ELSE 0 END) AS old_weight,
            MAX(total_count) AS total_count
          FROM ranked GROUP BY territory_id
        )
        SELECT territory_id,total_count,
          CASE WHEN recent_weight=0 THEN 0
            WHEN old_weight>0 THEN 0.5*(recent_sum/recent_weight)+0.5*(old_sum/old_weight)
            ELSE recent_sum/recent_weight END AS average
        FROM aggregated`;
      // Start identity/role lookup alongside the aggregate and detail queries; this removes a
      // serial wait for the viewer's own rating after every other territory read has completed.
      const viewerDataPromise = (async () => {
        const viewer = await getCurrentUser(request, env);
        const viewerRole = viewer?.id ? await getRoleByTelegramId(env, Number(viewer.id), viewer.username || '') : 'user';
        let ownRatings = { results: [] };
        if (viewer?.id) {
          if (viewerRole === 'inspector' || viewerRole === 'main_inspector') {
            const ownSql = `SELECT territory_id,integrity,comfort,atmosphere,detail,created_at FROM inspector_ratings WHERE telegram_id=?${detailId ? ' AND territory_id=?' : ''} ORDER BY created_at DESC`;
            const ownBinds = detailId ? [Number(viewer.id), detailId] : [Number(viewer.id)];
            ownRatings = await safeAll('my_inspector_rating', ownSql, ownBinds);
          } else {
            const ownSql = `SELECT territory_id,integrity,comfort,atmosphere,detail,created_at FROM ratings WHERE telegram_id=?${detailId ? ' AND territory_id=?' : ''}`;
            const ownBinds = detailId ? [Number(viewer.id), detailId] : [Number(viewer.id)];
            ownRatings = await safeAll('my_player_rating', ownSql, ownBinds);
          }
        }
        return { viewer, viewerRole, ownRatings };
      })();
      const [members, managersRaw, comments, screens, awards, ratings, inspectorRatings, viewerData] = await Promise.all([
        safeAll("members", memberSql, detailId ? [detailId] : []),
        safeAll("managers", managerSql, detailId ? [detailId] : []),
        commentsPromise,
        screensPromise,
        awardsPromise,
        safeAll("ratings", ratingSummarySql('ratings', 5, true), scopedBind),
        safeAll("inspector_ratings", ratingSummarySql('inspector_ratings', 2, false), scopedBind),
        viewerDataPromise,
      ]);
      markTiming('related-data');
  
      const byCity={},managersByCity={},commentsByCity={},screensByCity={},awardsByCity={},communityByCity={},curatorByCity={},votesByCity={},viewerRatingsByCity={};
      for(const m of members.results||[]) (byCity[m.territory_id]||=[]).push(m);
      for(const m of managersRaw.results||[]) (managersByCity[m.territory_id]||=[]).push(m);
      for(const c of comments.results||[]) (commentsByCity[c.territory_id]||=[]).push({...c,author:c.mc_nickname||`id${c.telegram_id}`,skin_url:skinUrlFromTexture(c.skin_texture_id,c.mc_nickname),reply:c.reply_text||null,likes:0,dislikes:0});
      const screenshotAuthors=new Map();
      for(const screenshot of screens.results||[]){
        const id=String(screenshot.telegram_id||'');
        if(id&&!screenshotAuthors.has(id))screenshotAuthors.set(id,String(screenshot.telegram_username||''));
      }
      const screenshotRoleEntries=await Promise.all([...screenshotAuthors.entries()].map(async([id,username])=>[id,await getRoleByTelegramId(env,id,username)]));
      const screenshotRoles=new Map(screenshotRoleEntries);
      for(const s of screens.results||[]){
        const authorRole=screenshotRoles.get(String(s.telegram_id||''))||'user';
        (screensByCity[s.territory_id]||=[]).push({...s,author:s.mc_nickname||`id${s.telegram_id}`,author_role:authorRole,is_inspector:authorRole==='inspector'||authorRole==='main_inspector',skin_url:skinUrlFromTexture(s.skin_texture_id,s.mc_nickname),url:`/api/screenshots/${s.id}`});
      }
      for(const award of awards.results||[]) (awardsByCity[award.territory_id]||=[]).push(award);
      for(const r of ratings.results||[]) { communityByCity[r.territory_id]=Number(r.average||0); votesByCity[r.territory_id]=Number(r.total_count||0); }
      for(const r of inspectorRatings.results||[]) curatorByCity[r.territory_id]=Number(r.average||0);
      const { viewer, viewerRole, ownRatings } = viewerData;
      for (const r of ownRatings.results || []) {
        if (viewerRole === 'inspector' || viewerRole === 'main_inspector') {
          if (!viewerRatingsByCity[r.territory_id]) viewerRatingsByCity[r.territory_id] = r;
        } else {
          viewerRatingsByCity[r.territory_id] = r;
        }
      }
      const territories=(result.results||[]).map(row=>{
        const parsed=parseRequestCoords(row.coords),ms=byCity[row.id]||[];
        const markerPosition = parsed ? worldCoordinateToPercent(parsed.x, parsed.z) : null;
        const x = markerPosition?.x ?? null;
        const y = markerPosition?.y ?? null;
        const vr=viewerRatingsByCity[row.id];
        const myRating=vr?{rated:true,next_at:Number(vr.created_at)+20*60*60*1000,values:{integrity:Number(vr.integrity),comfort:Number(vr.comfort),atmosphere:Number(vr.atmosphere),detail:Number(vr.detail)}}:{rated:false,next_at:null,values:null};
        const isGovernment=Number(row.is_government||0)===1;
        const ownerNickname=row.owner_mc_nickname||(Number(row.owner_telegram_id||0)>0?String(row.owner_input||'').trim():null)||null;
        const managerRows=managersByCity[row.id]||[];
        const managerIds=isGovernment?[]:[...new Set([Number(row.owner_telegram_id||0),...managerRows.map(m=>Number(m.telegram_id||0))].filter(Boolean))];
        const managers=isGovernment||summaryMode?[]:[{telegram_id:Number(row.owner_telegram_id||0),telegram_username:row.owner_telegram_username||null,mc_nickname:ownerNickname,xuid:row.owner_xuid||null,skin_texture_id:row.owner_skin_texture_id||null,skin_url:skinUrlFromTexture(row.owner_skin_texture_id,ownerNickname),role:'founder'},...managerRows.map(m=>({...m,telegram_id:Number(m.telegram_id),skin_url:skinUrlFromTexture(m.skin_texture_id,m.mc_nickname),role:'founder'}))].filter((m,i,a)=>m.telegram_id&&a.findIndex(x=>String(x.telegram_id)===String(m.telegram_id))===i);
        const isManagerViewer=viewer?.id ? managerIds.map(String).includes(String(viewer.id)) : false;
        const residentRows=isGovernment||summaryMode?[]:ms.map(m=>({telegram_id:Number(m.telegram_id),mc_nickname:m.mc_nickname||null,telegram_username:m.telegram_username||null,xuid:m.xuid||null,skin_texture_id:m.skin_texture_id||null,skin_url:skinUrlFromTexture(m.skin_texture_id,m.mc_nickname)}));
        const assetUrl = itemId => itemId ? `${new URL(request.url).origin}/api/customization/items/${encodeURIComponent(String(itemId))}/image` : null;
        // Fetch selected marker images through the dedicated image endpoint.
        const markerImage=assetUrl(row.marker_source_item_id);
        return {...row,marker_image:markerImage,banner_color:row.banner_color||'none',banner_gradient:row.banner_gradient||'aurora',awards:awardsByCity[row.id]||[],x,y,vox_x:parsed?.x??null,vox_z:parsed?.z??null,curator:curatorByCity[row.id]||0,community:communityByCity[row.id]||0,votes:votesByCity[row.id]||0,my_rating:myRating,owner:isGovernment?'':(ownerNickname||'Ник не указан'),owner_mc_nickname:isGovernment?null:ownerNickname,founder_mc_nickname:isGovernment?null:ownerNickname,managers,manager_telegram_ids:managerIds,manager_count:managerIds.length,is_manager:isManagerViewer,residents:summaryMode?[]:(isGovernment?[]:ms.map(m=>m.mc_nickname).filter(Boolean)),resident_rows:residentRows,resident_telegram_ids:isGovernment?[]:ms.map(m=>Number(m.telegram_id)),resident_count:isGovernment?0:ms.length+managerIds.length,recruitment_contact_username:isGovernment?null:(row.recruitment_contact_username||null),reviews:commentsByCity[row.id]||[],screenshots:screensByCity[row.id]||[],marker_url:markerImage,is_government:isGovernment};
      });
      markTiming('transform');
      const response=json({ok:true,territories,degraded:partialFailures.length>0,degradedAreas:[...new Set(partialFailures)]});
      response.headers.set('Cache-Control', 'private, no-store');
      response.headers.set('Server-Timing', [...timings, `total;dur=${Math.max(0, Date.now() - startedAt)}`].join(', '));
      return response;
    } catch(error) {
      console.error(JSON.stringify({event:'territories_read_failed',code:'D1_READ_FAILED'}));
      const response=json({ok:false,error:'Database error',details:String(error)},500);
      response.headers.set('Cache-Control', 'private, no-store');
      response.headers.set('Server-Timing', [...timings, `total;dur=${Math.max(0, Date.now() - startedAt)}`].join(', '));
      return response;
    }
  }
  return { getTerritories };
}
