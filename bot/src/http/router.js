export function createApiRouter(handlers = {}) {
  const {
    withCors,
    health,
    getAdminAwards,
    requireMainInspector,
    ensureWorldTables,
    json,
    grantTerritoryAward,
    notifyTerritoryManagers,
    escapeHtml,
    deleteTerritoryAwardById,
    addTelegramAwardPack,
    telegram,
    parseTelegramEmojiSetName,
    isTelegramCustomEmojiSet,
    getTelegramStickerFormat,
    deleteTelegramAwardPack,
    getD1Diagnostics,
    serveTelegramAwardSticker,
    TELEGRAM_API,
    getTerritories,
    createTerritory,
    getEvents,
    createEvent,
    updateEvent,
    deleteEvent,
    saveEventReminder,
    saveCityAdditionalInfo,
    getMe,
    claimNickname,
    claimTerritoryOwner,
    listManagedUsers,
    addManagedUser,
    updateManagedUser,
    deleteManagedUser,
    listInspectors,
    addInspector,
    removeInspector,
    saveRating,
    getRatings,
    addComment,
    getComments,
    updateComment,
    deleteComment,
    replyToComment,
    updateReply,
    deleteReply,
    uploadScreenshot,
    getScreenshots,
    serveScreenshot,
    deleteScreenshot,
    moderateScreenshot,
    renameTerritory,
    deleteTerritory,
    updateTerritoryCoords,
    updateTerritoryOwner,
    updateTerritoryManager,
    getUserSettings,
    saveUserSettings,
    getAdminGlobalSettings,
    saveAdminGlobalSetting,
    ensureGlobalSettingsTable,
    getMapSettings,
    saveMapSettings,
    getFaq,
    ensureMapSettingsTable,
    saveFaq,
    getHomeFeatureButton,
    requireUser,
    getRoleByTelegramId,
    saveHomeFeatureButton,
    requestInspectorRating,
    getVoxGridResponse,
    saveVoxCell,
    resetVoxGrid,
    getTreasury,
    treasuryDeposit,
    treasuryDonate,
    treasuryWithdraw,
    getCustomization,
    recheckAchievements,
    createCustomizationItem,
    setCustomizationItemVisibility,
    serveCustomizationItemImage,
    updateCustomizationItem,
    deleteCustomizationItem,
    reorderCustomizationItems,
    reorderCustomizationTags,
    purchaseCustomizationItem,
    toggleTerritoryAwardPlacement,
    updateCityCustomization,
    getCityCustomizationData,
    inviteResident,
    cancelResidentInvite,
    removeResident,
    leaveTerritory,
    promoteResident,
    demoteManager,
    getCityManagement,
    getRecruitment,
    saveRecruitment,
    setRecruitmentContact,
    webhook,
  } = handlers;

  return async function routeApiRequest(request, env, ctx, requestId) {
    const url = new URL(request.url);
    
        if (request.method === "OPTIONS") {
          return withCors(new Response(null, { status: 204 }));
        }
    
        if (url.pathname === "/api/health" && request.method === "GET") {
          return health(env, request);
        }
    
        if (url.pathname === "/api/admin/awards" && request.method === "GET") return getAdminAwards(request, env, { requireMainInspector, ensureWorldTables, json });
        if (url.pathname === "/api/admin/awards" && request.method === "POST") return grantTerritoryAward(request, env, { requireMainInspector, ensureWorldTables, json, notifyTerritoryManagers, escapeHtml });
        if (url.pathname.startsWith("/api/admin/awards/") && request.method === "DELETE") {
          return deleteTerritoryAwardById(request, env, decodeURIComponent(url.pathname.split("/").pop() || ""), { requireMainInspector, ensureWorldTables, json });
        }
        if (url.pathname === "/api/admin/award-packs" && request.method === "POST") return addTelegramAwardPack(request, env, { requireMainInspector, ensureWorldTables, json, telegram, parseTelegramEmojiSetName, isTelegramCustomEmojiSet, getTelegramStickerFormat });
        if (url.pathname.startsWith("/api/admin/award-packs/") && request.method === "DELETE") {
          return deleteTelegramAwardPack(request, env, decodeURIComponent(url.pathname.split("/").pop() || ""), { requireMainInspector, ensureWorldTables, json });
        }
        if (url.pathname === "/api/admin/diagnostics/d1" && request.method === "GET") {
          return getD1Diagnostics(request, env, { requireMainInspector, json });
        }
    
        if (url.pathname === "/api/telegram-sticker" && request.method === "GET") {
          return serveTelegramAwardSticker(request, env, { TELEGRAM_API, withCors, ensureWorldTables, telegram });
        }
    
        if (url.pathname === "/api/territories" && request.method === "GET") {
          return getTerritories(request, env);
        }
    
        if (url.pathname === "/api/territories" && request.method === "POST") {
          return createTerritory(request, env);
        }
    
        if (url.pathname === "/api/events" && request.method === "GET") return getEvents(request, env);
        if (url.pathname === "/api/events" && request.method === "POST") return createEvent(request, env);
        if (url.pathname === "/api/events" && request.method === "PATCH") return updateEvent(request, env);
        if (url.pathname === "/api/events" && request.method === "DELETE") return deleteEvent(request, env);
        if (url.pathname === "/api/events/reminder" && request.method === "POST") return saveEventReminder(request, env, false);
        if (url.pathname === "/api/events/reminder" && request.method === "DELETE") return saveEventReminder(request, env, true);
        if (url.pathname === "/api/city/additional-info" && request.method === "POST") return saveCityAdditionalInfo(request, env);
    
        if (url.pathname === "/api/me" && request.method === "POST") {
          return getMe(request, env, ctx);
        }
    
        if (url.pathname === "/api/profile/claim" && request.method === "POST") {
          return claimNickname(request, env);
        }
    
        if (url.pathname === "/api/territories/claim-owner" && request.method === "POST") {
          return claimTerritoryOwner(request, env);
        }
    
        if (url.pathname === "/api/admin/users" && request.method === "GET") {
          return listManagedUsers(request, env);
        }
        if (url.pathname === "/api/admin/users" && request.method === "POST") {
          return addManagedUser(request, env);
        }
        if (url.pathname.startsWith("/api/admin/users/") && request.method === "PATCH") {
          return updateManagedUser(request, env, url.pathname.split("/").pop());
        }
        if (url.pathname.startsWith("/api/admin/users/") && request.method === "DELETE") {
          return deleteManagedUser(request, env, url.pathname.split("/").pop());
        }
        if (url.pathname.startsWith("/api/admin/users/update/") && request.method === "POST") {
          return updateManagedUser(request, env, url.pathname.split("/").pop());
        }
        if (url.pathname.startsWith("/api/admin/users/delete/") && request.method === "POST") {
          return deleteManagedUser(request, env, url.pathname.split("/").pop());
        }
    
        if (url.pathname === "/api/inspectors/list" && request.method === "POST") {
          return listInspectors(request, env);
        }
    
        if (url.pathname === "/api/inspectors" && request.method === "POST") {
          return addInspector(request, env);
        }
    
        if (url.pathname.startsWith("/api/inspectors/") && request.method === "DELETE") {
          return removeInspector(request, env, url);
        }
    
        if (url.pathname === "/api/ratings" && request.method === "POST") {
          return saveRating(request, env);
        }
    
        if (url.pathname === "/api/ratings" && request.method === "GET") {
          return getRatings(request, env, url);
        }
    
        if (url.pathname === "/api/comments" && request.method === "POST") {
          return addComment(request, env);
        }
    
        if (url.pathname === "/api/comments" && request.method === "GET") {
          return getComments(request, env, url);
        }
    
        if (url.pathname === "/api/comments" && request.method === "PATCH") {
          return updateComment(request, env);
        }
    
        if (url.pathname === "/api/comments" && request.method === "DELETE") {
          return deleteComment(request, env);
        }
        if (url.pathname === "/api/comments/update" && request.method === "POST") {
          return updateComment(request, env);
        }
        if (url.pathname === "/api/comments/delete" && request.method === "POST") {
          return deleteComment(request, env);
        }
    
        if (url.pathname === "/api/comments/reply" && request.method === "POST") {
          return replyToComment(request, env);
        }
        if (url.pathname === "/api/comments/reply" && request.method === "PATCH") {
          return updateReply(request, env);
        }
        if (url.pathname === "/api/comments/reply" && request.method === "DELETE") {
          return deleteReply(request, env);
        }
    
        if (url.pathname === "/api/screenshots" && request.method === "POST") {
          return uploadScreenshot(request, env);
        }
    
        if (url.pathname === "/api/screenshots" && request.method === "GET") {
          return getScreenshots(request, env, url);
        }
    
        if (url.pathname.startsWith("/api/screenshots/") && request.method === "GET") {
          return serveScreenshot(request, env, url.pathname.split("/").pop());
        }
    
        if (url.pathname.startsWith("/api/screenshots/") && request.method === "DELETE") {
          const screenshotId = url.pathname.split("/").pop();
          return deleteScreenshot(request, env, screenshotId);
        }
    
        if (url.pathname.startsWith("/api/screenshots/") && request.method === "POST") {
          const screenshotId = url.pathname.split("/").pop();
          return moderateScreenshot(request, env, screenshotId);
        }
    
        if (url.pathname === "/api/admin/territories/rename" && request.method === "POST") {
          return renameTerritory(request, env);
        }
    
        if (url.pathname === "/api/admin/territories/delete" && request.method === "POST") {
          return deleteTerritory(request, env);
        }
    
        if (url.pathname === "/api/admin/territories/coords" && request.method === "POST") {
          return updateTerritoryCoords(request, env);
        }
    
        if (url.pathname === "/api/admin/territories/owner" && request.method === "POST") {
          return updateTerritoryOwner(request, env);
        }
    
        if (url.pathname === "/api/admin/territories/manager" && request.method === "POST") {
          return updateTerritoryManager(request, env);
        }
    
        if (url.pathname === "/api/user-settings" && request.method === "GET") {
          return getUserSettings(request, env);
        }
        if (url.pathname === "/api/user-settings" && request.method === "POST") {
          return saveUserSettings(request, env);
        }
    
        if (url.pathname === "/api/admin/global-settings" && request.method === "GET") {
          return getAdminGlobalSettings(request, env, { requireMainInspector, ensureGlobalSettingsTable, json });
        }
        if (url.pathname === "/api/admin/global-settings" && request.method === "POST") {
          return saveAdminGlobalSetting(request, env, { requireMainInspector, ensureGlobalSettingsTable, json });
        }
    
        if (url.pathname === "/api/map" && (request.method === "GET" || request.method === "HEAD")) {
          return getMapSettings(request, env);
        }
    
        if (url.pathname === "/api/map" && request.method === "POST") {
          return saveMapSettings(request, env, requestId);
        }
        if (url.pathname === "/api/faq" && request.method === "GET") {
          return getFaq(env, { ensureMapSettingsTable, json });
        }
    
        if (url.pathname === "/api/faq" && request.method === "POST") {
          return saveFaq(request, env, { requireMainInspector, ensureMapSettingsTable, json });
        }
    
        if (url.pathname === "/api/home-feature-button" && request.method === "GET") {
          return getHomeFeatureButton(request, env, { requireUser, ensureWorldTables, ensureMapSettingsTable, getRoleByTelegramId, json });
        }
        if (url.pathname === "/api/home-feature-button" && request.method === "POST") {
          return saveHomeFeatureButton(request, env, { requireMainInspector, ensureMapSettingsTable, json });
        }
    
        if (url.pathname === "/api/request-inspector-rating" && request.method === "POST") {
          return requestInspectorRating(request, env);
        }
    
        if (url.pathname === '/api/vox-grid' && request.method === 'GET') {
          return getVoxGridResponse(request, env);
        }
        if (url.pathname === '/api/vox-grid' && request.method === 'POST') {
          return saveVoxCell(request, env);
        }
        if (url.pathname === '/api/vox-grid/reset' && request.method === 'POST') {
          return resetVoxGrid(request, env);
        }
        if (url.pathname === '/api/treasury' && request.method === 'GET') return getTreasury(request, env);
        if (url.pathname === '/api/treasury/deposit' && request.method === 'POST') return treasuryDeposit(request, env);
        if (url.pathname === '/api/treasury/donate' && request.method === 'POST') return treasuryDonate(request, env);
        if (url.pathname === '/api/treasury/withdraw' && request.method === 'POST') return treasuryWithdraw(request, env);
        if (url.pathname === '/api/customization' && request.method === 'GET') {
          return getCustomization(request, env);
        }
        if (url.pathname === '/api/achievements/recheck' && request.method === 'POST') {
          return recheckAchievements(request, env);
        }
        if (url.pathname === '/api/customization/items' && request.method === 'POST') {
          return createCustomizationItem(request, env);
        }
        if (url.pathname === '/api/customization/items/visibility' && request.method === 'POST') {
          return setCustomizationItemVisibility(request, env);
        }
        if (request.method === 'GET' && /^\/api\/customization\/items\/[^/]+\/image$/.test(url.pathname)) {
          const itemId = decodeURIComponent(url.pathname.split('/').slice(-2, -1)[0] || '');
          return serveCustomizationItemImage(request, env, itemId);
        }
        if (url.pathname.startsWith('/api/customization/items/') && request.method === 'PATCH') {
          return updateCustomizationItem(request, env, url.pathname.split('/').pop());
        }
        if (url.pathname.startsWith('/api/customization/items/') && request.method === 'DELETE') {
          return deleteCustomizationItem(request, env, url.pathname.split('/').pop());
        }
        if (url.pathname === '/api/customization/items/reorder' && request.method === 'POST') {
          return reorderCustomizationItems(request, env);
        }
        if (url.pathname === '/api/customization/tags/reorder' && request.method === 'POST') {
          return reorderCustomizationTags(request, env);
        }
        if (url.pathname === '/api/customization/purchase' && request.method === 'POST') {
          return purchaseCustomizationItem(request, env, ctx);
        }
        if (url.pathname === '/api/customization/city/award' && request.method === 'POST') {
          return toggleTerritoryAwardPlacement(request, env);
        }
        if (url.pathname === '/api/customization/city' && request.method === 'POST') {
          return updateCityCustomization(request, env);
        }
        if (url.pathname === '/api/customization/city' && request.method === 'GET') {
          return getCityCustomizationData(request, env, url);
        }
        if (url.pathname === '/api/city/invite' && request.method === 'POST') {
          return inviteResident(request, env);
        }
        if (url.pathname === '/api/city/invite/cancel' && request.method === 'POST') {
          return cancelResidentInvite(request, env);
        }
        if (url.pathname === '/api/city/remove-resident' && request.method === 'POST') { return removeResident(request, env); }
        if (url.pathname === '/api/city/leave' && request.method === 'POST') { return leaveTerritory(request, env); }
        if (url.pathname === '/api/city/promote-resident' && request.method === 'POST') { return promoteResident(request, env); }
        if (url.pathname === '/api/city/demote-manager' && request.method === 'POST') { return demoteManager(request, env); }
        if (url.pathname === '/api/city/management' && request.method === 'GET') {
          return getCityManagement(request, env, url);
        }
        if (url.pathname === "/api/recruitment" && request.method === "GET") {
          return getRecruitment(env);
        }
    
        if (url.pathname === "/api/recruitment" && request.method === "POST") { return saveRecruitment(request, env); }
        if (url.pathname === "/api/recruitment/contact" && request.method === "POST") { return setRecruitmentContact(request, env); }
    
        if (url.pathname === "/api/webhook" && request.method === "POST") {
          return webhook(request, env);
        }
    
        if (url.pathname === "/" && request.method === "GET") {
          return json({
            ok: true,
            worker: "voxygen",
            message: "Voxygen backend is running",
            endpoints: {
              health: "/api/health",
              territories: "/api/territories",
              me: "/api/me",
              inspectors: "/api/inspectors",
              ratings: "/api/ratings",
              comments: "/api/comments",
              screenshots: "/api/screenshots",
              recruitment: "/api/recruitment",
              events: "/api/events",
              faq: "/api/faq",
              requestInspectorRating: "/api/request-inspector-rating",
              webhook: "/api/webhook",
            },
          });
        }
    
        return json({
          ok: false,
          error: "Route not found",
          pathname: url.pathname,
        }, 404);
  };
}
