// Voxygen-Version: v54
// ============================================================
// VOXYGEN BACKEND
// v43: GitHub Releases is the only map-file storage; D1 stores only its URL and content type
// Cloudflare Worker + D1 + Telegram Mini App
// ============================================================

import {
  isValidWorldCoordinate,
  worldCoordinateToPercent,
} from '../../shared/world-map-coordinates.js';
import { json, withCors } from './shared/responses.js';
import { verifyInitData, getCurrentUser } from './auth/telegram.js';
import { createPermissions } from './auth/permissions.js';
import { createInspectorManagementService } from './features/admin-tools/inspectors-service.js';
import { createAccountCleanupService } from './features/admin-tools/account-cleanup-service.js';
import { createIdentityTransferService } from './features/users/identity-transfer-service.js';
import { createUserManagementService } from './features/users/management-service.js';
import { createUserProfileService } from './features/users/profile-service.js';
import { createUserRegistrationService } from './features/users/registration-service.js';
import { createTerritoryApprovalService } from './features/territories/approval-service.js';
import { createTerritoryOwnershipService } from './features/territories/ownership-service.js';
import { createTerritoryAdministrationService } from './features/territories/administration-service.js';
import { telegram, telegramMultipart, telegramFile } from './telegram/api.js';
import { escapeTelegramHtml, formatTelegramNickname, stripMinecraftFormatting, normalizeVisualCommandText } from './telegram/formatting.js';
import { normalizeUsername, normalizeMcNickname } from './shared/identity.js';
import { formatTerritoryCoords, formatCoordinatePair } from './features/territories/formatting.js';
import { normalizeUserTimezone, formatEventTimeForUser } from './features/events/time-formatting.js';
import { createTelegramWebhookHandler } from './telegram/webhook.js';
import { createTelegramNotificationsService } from './telegram/notifications.js';
import { createEventsService } from './features/events/service.js';
import { createTreasuryService } from './features/treasury/service.js';
import { createAchievementService, achievementPayload, achievementRequirementError } from './features/customization/achievements.js';
import { createCustomizationAdminService } from './features/customization/admin-service.js';
import { createCustomizationCatalogService } from './features/customization/catalog-service.js';
import { createCityAppearanceService } from './features/customization/city-appearance-service.js';
import { createVisualEquipmentService, visualHasTag } from './features/customization/visual-equipment-service.js';
import { cleanupCustomizationCategories } from './features/customization/category-maintenance.js';
import { createManagerChangeService } from './features/territories/manager-change-service.js';
import { createTerritoryFeedbackService } from './features/territories/feedback-service.js';
import { createTerritoryScreenshotsService } from './features/territories/screenshots-service.js';
import { createScreenshotMediaService } from './features/territories/screenshot-media-service.js';
import { createTerritoryMembershipService } from './features/territories/membership-service.js';
import { createTerritoryRecruitmentService } from './features/territories/recruitment-service.js';
import { createTerritoryReadService } from './features/territories/read-service.js';
import { createCustomizationMediaService } from './features/customization/media-service.js';
import { createTerritoryManagerReadService } from './features/territories/manager-read-service.js';
import { createTerritoryMetricsService } from './features/territories/metrics-service.js';
import { createTerritorySettingsService } from './features/territories/settings-service.js';
import { createTerritoryCreationService } from './features/territories/creation-service.js';
import { createManagerChangeVotingService } from './features/territories/manager-change-voting-service.js';
import { createCustomizationPurchaseService } from './features/customization/purchase-service.js';
import { createVisualDiscountHandler, parseVisualDiscountCommand } from './features/customization/telegram-discounts.js';
import { createVisualInventoryHandler, parseVisualInventoryCandidates as parseVisualInventoryCandidatesFromFeature } from './features/customization/telegram-inventory.js';
import { createTelegramBankHandler, parseBankCommand, isPrivateBankerMessage, applyBankBalanceChange } from './features/treasury/telegram-bank.js';
import { createGemWithdrawalHandler, formatGemWithdrawalBankerNotification, parseGemWithdrawalCommand } from './features/treasury/telegram-withdrawal.js';
import { createDatabaseInitialization } from './db/initialization.js';
import { parseRequestCoords, parseTwoCoordinates } from './shared/validation.js';
import { getD1Diagnostics } from './features/diagnostics/d1-diagnostics.js';
import { createHealthService } from './features/diagnostics/health-service.js';
import { createApiRouter } from './http/router.js';
import { createScheduledHandler } from './scheduler.js';
import { createStorageLifecycleCleanupService } from './features/storage/lifecycle-cleanup-service.js';
import { createWorldMapReadService } from './features/world-map/read-service.js';
import { createWorldMapPublishService } from './features/world-map/publish-service.js';
import { getAdminGlobalSettings, saveAdminGlobalSetting } from './features/admin-tools/global-settings.js';
import { createUserSettingsService } from './features/settings/service.js';
import { isValidSkinTextureId, syncGeyserSkinForUser, skinUrlFromTexture } from './features/users/skin-service.js';
import {
  getFaq,
  saveFaq,
  getHomeFeatureButton,
  saveHomeFeatureButton,
} from './features/admin-tools/site-content.js';
import {
  isSafeTelegramTgsAnimation,
  parseTelegramEmojiSetName,
  isTelegramCustomEmojiSet,
  getTelegramStickerFormat,
  getTelegramStickerFileExtension,
  isTelegramStickerExtensionAllowed,
  serveTelegramAwardSticker,
} from './features/awards/sticker-delivery.js';
import {
  getAdminAwards,
  addTelegramAwardPack,
  deleteTelegramAwardPack,
  grantTerritoryAward,
  deleteTerritoryAwardById,
} from './features/awards/award-management.js';
import { createTerritoryAwardPlacementService } from './features/awards/placement-service.js';
export {
  isSafeTelegramTgsAnimation,
  parseTelegramEmojiSetName,
  isTelegramCustomEmojiSet,
  getTelegramStickerFormat,
  getTelegramStickerFileExtension,
  isTelegramStickerExtensionAllowed,
};


const {
  ensureWorldTables,
  ensureManagerChangeTables,
  ensureRecruitmentTable,
  ensureMapSettingsTable,
  ensureApprovalSessionsTable,
  ensureUserPreferenceTables,
  ensureGlobalSettingsTable,
  ensureUserDirectoryTable,
  ensureEventsTables,
} = createDatabaseInitialization({
  cleanupCustomizationCategories,
});
const {
  getRoleByTelegramId,
  requireUser,
  requireVerifiedUser,
  requireMainInspector,
  isTerritoryManager,
} = createPermissions({ getCurrentUser, json, ensureWorldTables });

const {
  saveScreenshotWithMediaMessages,
  deleteScreenshotMediaMessages,
  removeScreenshotModerationButtons,
  deleteTelegramScreenshotMessages,
  deleteScreenshotMediaForIds,
} = createScreenshotMediaService({ telegram });

const { listInspectors, addInspector, removeInspector } = createInspectorManagementService({
  requireMainInspector,
  ensureWorldTables,
  json,
});

const escapeHtml = escapeTelegramHtml;

const { health } = createHealthService({ telegram, json });

const {
  getTerritoryManagerRows,
  getTreasuryManagerCities,
} = createTerritoryManagerReadService({ skinUrlFromTexture });

const { calculateTerritoryScores } = createTerritoryMetricsService();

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
  telegramMultipart,
  escapeHtml,
  formatTelegramNickname,
});

const {
  cleanupLegacyMapStorage,
  getMapSettings,
  invalidateMapSettingsCache,
} = createWorldMapReadService({ ensureMapSettingsTable, json, withCors });

const { saveMapSettings } = createWorldMapPublishService({
  requireMainInspector,
  cleanupLegacyMapStorage,
  json,
  invalidateMapSettingsCache,
});

const {
  renameTerritory,
  updateTerritoryCoords,
  saveCityAdditionalInfo,
} = createTerritorySettingsService({
  requireUser,
  requireMainInspector,
  ensureWorldTables,
  isTerritoryManager,
  isValidWorldCoordinate,
  json,
});

const { uploadCustomizationItemDocument, serveCustomizationItemImage } = createCustomizationMediaService({ ensureWorldTables, telegramMultipart, telegram, telegramFile, withCors });

const { getTerritories } = createTerritoryReadService({
  ensureRecruitmentTable,
  ensureWorldTables,
  getCurrentUser,
  getRoleByTelegramId,
  json,
  parseRequestCoords,
  skinUrlFromTexture,
  visualHasTag,
  worldCoordinateToPercent,
});

function parseVisualInventoryCandidates(rawText, items) {
  return parseVisualInventoryCandidatesFromFeature(rawText, items, normalizeVisualCommandText);
}

const {
  getTreasury,
  executeIdempotentFinancialTransfer,
  treasuryDeposit,
  treasuryDonate,
  treasuryWithdraw,
} = createTreasuryService({
  requireUser,
  ensureWorldTables,
  isTerritoryManager,
  json,
  notifyTerritoryManagers,
  escapeHtml,
});

const handleUserGemWithdrawal = createGemWithdrawalHandler({
  ensureWorldTables,
  ensureEventsTables,
  isTerritoryManager,
  executeIdempotentFinancialTransfer,
  telegram,
  json,
  stripMinecraftFormatting,
  notifyTerritoryManagers,
});

const handleVisualDiscountMessage = createVisualDiscountHandler({
  ensureWorldTables,
  normalizeVisualCommandText,
  stripMinecraftFormatting,
  visualHasTag,
  telegram,
  json,
});

const handleBankMessage = createTelegramBankHandler({
  ensureWorldTables,
  ensureEventsTables,
  ensureUserDirectoryTable,
  normalizeVisualCommandText,
  stripMinecraftFormatting,
  escapeHtml,
  formatTelegramNickname,
  telegram,
  json,
  notifyTerritoryManagers,
  parseVisualDiscountCommand,
  handleVisualDiscountMessage,
});

const {
  purgeExpiredEvents,
  getEvents,
  eventDateExceedsTwoMonths,
  addUtcCalendarMonths,
  calculateDiscountedPrice,
  createEvent,
  updateEvent,
  deleteEvent,
  saveEventReminder,
  deliverEventReminders,
} = createEventsService({
  ensureEventsTables,
  ensureWorldTables,
  ensureUserPreferenceTables,
  requireUser,
  requireMainInspector,
  getCurrentUser,
  getRoleByTelegramId,
  isTerritoryManager,
  json,
  telegram,
  normalizeUserTimezone,
  escapeHtml,
  stripMinecraftFormatting,
  formatEventTimeForUser,
  formatTerritoryCoords,
});

const {
  ensureFirstCityMarker,
  territoryCanUseVisual,
  reconcileTerritoryVisualEquipment,
} = createVisualEquipmentService({
  getTerritoryManagerRows,
});

const {
  rekeyManagedUserId,
  buildStaleDestinationOwnerTransferStatements,
} = createIdentityTransferService({
  ensureWorldTables,
  ensureRecruitmentTable,
  ensureManagerChangeTables,
  ensureApprovalSessionsTable,
  ensureUserPreferenceTables,
  ensureEventsTables,
  ensureGlobalSettingsTable,
  normalizeUsername,
  reconcileTerritoryVisualEquipment,
});

const {
  evaluateAchievementsForTerritory,
  recheckAchievements,
} = createAchievementService({
  calculateTerritoryScores,
  ensureFirstCityMarker,
  sendTerritoryNotificationToUser,
  escapeHtml,
  requireMainInspector,
  ensureWorldTables,
  json,
});

const {
  repairOrphanedTerritoryOwnersForUser,
  buildOrphanedOwnerRepairStatement,
  buildUnclaimedOwnerRepairStatement,
} = createTerritoryOwnershipService({
  reconcileTerritoryVisualEquipment,
  evaluateAchievementsForTerritory,
});

const {
  startTerritoryApproval,
  handleTerritoryApprovalStep,
  handleTerritoryCallback,
} = createTerritoryApprovalService({
  ensureWorldTables,
  ensureApprovalSessionsTable,
  telegram,
  normalizeUsername,
  parseTwoCoordinates,
  isValidWorldCoordinate,
  visualHasTag,
  evaluateAchievementsForTerritory,
  formatCoordinatePair,
  getRoleByTelegramId,
  json,
});

const { createTerritory } = createTerritoryCreationService({
  verifyInitData,
  ensureWorldTables,
  getRoleByTelegramId,
  parseTwoCoordinates,
  isValidWorldCoordinate,
  normalizeUsername,
  json,
  telegram,
  escapeHtml,
  formatCoordinatePair,
  evaluateAchievementsForTerritory,
});

const {
  saveRating,
  requestInspectorRating,
  addComment,
  updateComment,
  deleteComment,
  replyToComment,
  updateReply,
  deleteReply,
  getComments,
} = createTerritoryFeedbackService({
  requireUser,
  requireVerifiedUser,
  ensureWorldTables,
  parseRequestCoords,
  formatTerritoryCoords,
  getRoleByTelegramId,
  isTerritoryManager,
  calculateTerritoryScores,
  notifyTerritoryManagers,
  evaluateAchievementsForTerritory,
  normalizeUsername,
  formatTelegramNickname,
  skinUrlFromTexture,
  escapeHtml,
  telegram,
  json,
});

const {
  uploadScreenshot,
  getScreenshots,
  moderateScreenshot,
  deleteScreenshot,
  serveScreenshot,
  handleScreenshotCallback,
} = createTerritoryScreenshotsService({
  requireUser,
  requireVerifiedUser,
  ensureWorldTables,
  getRoleByTelegramId,
  getTerritoryManagerRows,
  normalizeUsername,
  isTerritoryManager,
  telegram,
  telegramMultipart,
  telegramFile,
  saveScreenshotWithMediaMessages,
  deleteScreenshotMediaMessages,
  removeScreenshotModerationButtons,
  deleteTelegramScreenshotMessages,
  evaluateAchievementsForTerritory,
  ensureUserPreferenceTables,
  sendTerritoryNotificationToUser,
  json,
  withCors,
});

const {
  createCustomizationItem,
  updateCustomizationItem,
  setCustomizationItemVisibility,
  deleteCustomizationItem,
  reorderCustomizationItems,
  reorderCustomizationTags,
} = createCustomizationAdminService({
  requireMainInspector,
  ensureWorldTables,
  json,
  achievementPayload,
  achievementRequirementError,
  cleanupCustomizationCategories,
  evaluateAchievementsForTerritory,
  reconcileTerritoryVisualEquipment,
  uploadCustomizationItemDocument,
  createId: () => crypto.randomUUID(),
});

const handleVisualInventoryCommand = createVisualInventoryHandler({
  ensureWorldTables,
  ensureUserDirectoryTable,
  normalizeVisualCommandText,
  reconcileTerritoryVisualEquipment,
  evaluateAchievementsForTerritory,
  ensureFirstCityMarker,
  escapeHtml,
  formatTelegramNickname,
  telegram,
  json,
});

const { getCustomization } = createCustomizationCatalogService({
  requireUser,
  ensureWorldTables,
  getTreasuryManagerCities,
  cleanupCustomizationCategories,
  getRoleByTelegramId,
  calculateDiscountedPrice,
  getTerritoryManagerRows,
  ensureFirstCityMarker,
  json,
});
const { toggleTerritoryAwardPlacement } = createTerritoryAwardPlacementService({
  requireUser,
  ensureWorldTables,
  isTerritoryManager,
  getRoleByTelegramId,
  json,
});
const { getCityCustomizationData, updateCityCustomization } = createCityAppearanceService({
  requireUser,
  ensureWorldTables,
  isTerritoryManager,
  getRoleByTelegramId,
  visualHasTag,
  getTerritoryManagerRows,
  json,
});
const { purchaseCustomizationItem } = createCustomizationPurchaseService({
  requireUser,
  ensureWorldTables,
  getTreasuryManagerCities,
  getRoleByTelegramId,
  calculateDiscountedPrice,
  notifyBankerOfPurchase,
  notifyTerritoryManagers,
  escapeHtml,
  formatTelegramNickname,
  ensureFirstCityMarker,
  evaluateAchievementsForTerritory,
  json,
});
const {
  hideRecruitmentIfContactLost,
  saveRecruitment,
  setRecruitmentContact,
} = createTerritoryRecruitmentService({
  requireUser,
  ensureRecruitmentTable,
  isTerritoryManager,
  normalizeUsername,
  json,
});

const {
  completeRequiredAccountCleanup,
  transferTerritoryOwnerAfterAccountRemoval,
  removeAccountUserContent,
  removeManagedUserRelations,
} = createAccountCleanupService({
  ensureWorldTables,
  ensureManagerChangeTables,
  ensureApprovalSessionsTable,
  ensureUserPreferenceTables,
  ensureEventsTables,
  ensureGlobalSettingsTable,
  hideRecruitmentIfContactLost,
  reconcileTerritoryVisualEquipment,
});

const {
  syncUserDirectory,
  listManagedUsers,
  addManagedUser,
  updateManagedUser,
  purgeLegacyRemovedUsers,
  deleteManagedUser,
} = createUserManagementService({
  requireMainInspector,
  ensureWorldTables,
  ensureUserDirectoryTable,
  json,
  normalizeUsername,
  telegram,
  syncGeyserSkinForUser,
  skinUrlFromTexture,
  repairOrphanedTerritoryOwnersForUser,
  rekeyManagedUserId,
  hideRecruitmentIfContactLost,
  removeManagedUserRelations,
});

const {
  syncTelegramUsernameEverywhere,
  getMe,
} = createUserProfileService({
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
});
const {
  inviteResident,
  getCityManagement,
  getMainInspectorCityManagement,
  manageMainInspectorCityRoster,
  cancelResidentInvite,
  removeResident,
  leaveTerritory,
  handleResidentInviteCallback,
  notifyPendingInvitesForUser,
  deliverPendingInviteNotifications,
} = createTerritoryMembershipService({
  requireUser,
  requireMainInspector,
  ensureWorldTables,
  json,
  normalizeMcNickname,
  isTerritoryManager,
  telegram,
  escapeHtml,
  getTerritoryManagerRows,
  skinUrlFromTexture,
  notifyTerritoryManagersDirect,
  formatTelegramNickname,
  hideRecruitmentIfContactLost,
  reconcileTerritoryVisualEquipment,
  evaluateAchievementsForTerritory,
  ensureFirstCityMarker,
});

const {
  claimNickname,
  handleNicknameCallback,
} = createUserRegistrationService({
  requireUser,
  ensureWorldTables,
  json,
  normalizeUsername,
  escapeHtml,
  telegram,
  getRoleByTelegramId,
  syncGeyserSkinForUser,
  notifyPendingInvitesForUser,
});
const { applyManagerChange } = createManagerChangeService({
  telegram,
  escapeHtml,
  hideRecruitmentIfContactLost,
  notifyTerritoryManagers,
  evaluateAchievementsForTerritory,
});
const {
  claimManagerChangeFinalization,
  recordManagerChangeVote,
  finalizeManagerChangeRequest,
  expireManagerChangeRequests,
  isEligibleManagerChangeVoter,
  handleManagerVoteCallback,
} = createManagerChangeVotingService({
  ensureManagerChangeTables,
  applyManagerChange,
  telegram,
  escapeHtml,
  formatTelegramNickname,
  isTerritoryManager,
  json,
});

const {
  deleteTerritory,
  promoteResident,
  demoteManager,
  updateTerritoryOwner,
  updateTerritoryManager,
} = createTerritoryAdministrationService({
  requireUser,
  requireMainInspector,
  ensureWorldTables,
  ensureEventsTables,
  ensureManagerChangeTables,
  ensureApprovalSessionsTable,
  isTerritoryManager,
  getTerritoryManagerRows,
  applyManagerChange,
  notifyTerritoryManagers,
  telegram,
  escapeHtml,
  formatTelegramNickname,
  normalizeUsername,
  json,
  deleteScreenshotMediaForIds,
  hideRecruitmentIfContactLost,
  ensureFirstCityMarker,
  evaluateAchievementsForTerritory,
});
const { getUserSettings, saveUserSettings } = createUserSettingsService({
  requireUser,
  ensureWorldTables,
  ensureUserPreferenceTables,
  ensureGlobalSettingsTable,
  getRoleByTelegramId,
  normalizeUserTimezone,
  json,
});
const webhook = createTelegramWebhookHandler({
  json,
  ensureWorldTables,
  telegram,
  syncTelegramUsernameEverywhere,
  getRoleByTelegramId,
  handleNicknameCallback,
  handleScreenshotCallback,
  handleResidentInviteCallback,
  handleManagerVoteCallback,
  handleTerritoryCallback,
  notifyPendingInvitesForUser,
  handleUserGemWithdrawal,
  handleBankMessage,
  handleTerritoryApprovalStep,
  handleVisualInventoryCommand,
});

const apiRouter = createApiRouter({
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
  telegramFile,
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
  listManagedUsers,
  addManagedUser,
  updateManagedUser,
  deleteManagedUser,
  listInspectors,
  addInspector,
  removeInspector,
  saveRating,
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
  getTreasury,
  treasuryDeposit,
  treasuryDonate,
  treasuryWithdraw,
  getCustomization,
  serveCustomizationItemImage,
  recheckAchievements,
  createCustomizationItem,
  setCustomizationItemVisibility,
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
  getMainInspectorCityManagement,
  manageMainInspectorCityRoster,
  saveRecruitment,
  setRecruitmentContact,
  webhook,
});

const { cleanupExpiredStorageRows } = createStorageLifecycleCleanupService({
  ensureWorldTables,
  ensureEventsTables,
});

const scheduledHandler = createScheduledHandler({
  cleanupExpiredStorageRows,
  deliverEventReminders,
  purgeExpiredEvents,
  expireManagerChangeRequests,
  deliverPendingInviteNotifications,
});

export default {
  async scheduled(controller, env, ctx) {
    return scheduledHandler(controller, env, ctx);
  },
  async fetch(request, env, ctx) {
    const requestStartedAt = Date.now();
    const requestId = crypto.randomUUID();
    let response;
    try {
      response = await (async () => {
        try {
          return await apiRouter(request, env, ctx, requestId);
        } catch (error) {
          const errorMessage = String(error?.message || error || "Unknown error")
            .replace(/[\r\n\t]+/g, " ")
            .replace(/\b\d{8,}:[A-Za-z0-9_-]{20,}\b/g, "[redacted]")
            .slice(0, 240);
          console.error(JSON.stringify({
            event: "worker_request_failed",
            requestId,
            route: new URL(request.url).pathname,
            method: request.method,
            code: "INTERNAL_ERROR",
            errorType: String(error?.name || "Error").slice(0, 40),
            errorMessage,
          }));
          return json({ ok: false, error: "Сервер временно недоступен. Повторите попытку.", code: "INTERNAL_ERROR" }, 500);
        }
      })();
    } catch (error) {
      // Route handlers often return promises. A rejection from one of those
      // promises reaches this outer catch, so retain its safe diagnostic details.
      const errorMessage = String(error?.message || error || "Unknown error")
        .replace(/[\r\n\t]+/g, " ")
        .replace(/\b\d{8,}:[A-Za-z0-9_-]{20,}\b/g, "[redacted]")
        .slice(0, 240);
      console.error(JSON.stringify({
        event: "worker_response_failed",
        requestId,
        route: new URL(request.url).pathname,
        method: request.method,
        code: "RESPONSE_ERROR",
        errorType: String(error?.name || "Error").slice(0, 40),
        errorMessage,
      }));
      response = json({ ok: false, error: "Сервер временно недоступен. Повторите попытку.", code: "RESPONSE_ERROR" }, 500);
    }

    const headers = new Headers(response.headers);
    headers.set("X-Request-ID", requestId);
    const workerTiming = `worker;dur=${Math.max(0, Date.now() - requestStartedAt)}`;
    const routeTiming = headers.get('Server-Timing');
    headers.set('Server-Timing', routeTiming ? `${routeTiming}, ${workerTiming}` : workerTiming);
    if (response.status >= 400) {
      let responseCode = response.status >= 500 ? "SERVER_ERROR" : "HTTP_ERROR";
      try {
        const body = await response.clone().json();
        if (body && typeof body.code === "string") responseCode = body.code.slice(0, 64);
      } catch {}
      const log = {
        event: "api_response_error",
        requestId,
        route: new URL(request.url).pathname,
        method: request.method,
        status: response.status,
        code: responseCode,
      };
      (response.status >= 500 ? console.error : console.warn)(JSON.stringify(log));
    }
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },
};

export { formatGemWithdrawalBankerNotification, applyManagerChange, verifyInitData, parseGemWithdrawalCommand, parseBankCommand, parseVisualDiscountCommand,  eventDateExceedsTwoMonths, addUtcCalendarMonths, calculateDiscountedPrice, parseVisualInventoryCandidates, isPrivateBankerMessage, applyBankBalanceChange, executeIdempotentFinancialTransfer, isTerritoryManager, isEligibleManagerChangeVoter, territoryCanUseVisual, completeRequiredAccountCleanup, claimManagerChangeFinalization, recordManagerChangeVote, transferTerritoryOwnerAfterAccountRemoval, removeAccountUserContent, buildStaleDestinationOwnerTransferStatements, buildOrphanedOwnerRepairStatement, buildUnclaimedOwnerRepairStatement };
