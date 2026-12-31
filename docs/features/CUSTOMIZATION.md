# Customization screen and visual editor

**Status:** current implementation  
**Updated:** 2026-12-10  
**UI source:** `src/features/customization/CustomizationScreen.jsx`; government-territory appearance editor: `src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx`  
**Shared palette:** `src/features/customization/VisualColorPicker.jsx`  
**Backend composition:** `bot/src/worker.js` constructs `bot/src/features/customization/catalog-service.js`, `admin-service.js`, `achievements.js`, `purchase-service.js`, `city-appearance-service.js`, `visual-equipment-service.js` and the shared `category-maintenance.js` helper. **HTTP dispatch:** `bot/src/http/router.js`. Telegram discount and inventory handling live in their respective customization feature modules.

## Purpose

The customization screen displays the visual catalog and inventory, allows users to switch between their personal account and eligible territory treasuries, and provides main-inspector controls for visual creation, editing, visibility, ordering and achievement rechecks.

## Module boundaries

- `CustomizationScreen` owns catalog/inventory state, personal-vs-treasury scope, stale-request guards, purchase and reorder operations, filters and account-balance refresh.
- `VisualEditModal`, `AchievementFields` and `makeVisualForm` own the visual editor form and its fields.
- `VisualColorPicker` exports the palette and circular color control shared with territory banner editing in `src/features/territory-management/CityManagementProfile.jsx`.
- `bot/src/features/customization/telegram-discounts.js` owns Telegram banker discount parsing, active visual selection, atomic application, expiry and duplicate-update protection. Worker injects shared normalization, visual-tag matching, DB initialization, Telegram and response helpers.
- `bot/src/features/customization/telegram-inventory.js` owns main-inspector Telegram commands for granting/removing visuals from personal and territory inventories. It receives DB initialization, identity lookup, formatting, equipment reconciliation and marker initialization from `visual-equipment-service.js` through Worker composition, plus achievement checks and Telegram delivery; `worker.js` retains the shared text normalizer and webhook composition.
- `bot/src/features/customization/achievements.js` owns achievement requirement parsing/validation, territory progress evaluation, automatic visual/award persistence and the main-inspector recheck endpoint. It receives score calculation, marker setup from `visual-equipment-service.js` through Worker composition, notification, authorization, DB initialization and response helpers.
- `bot/src/features/customization/admin-service.js` owns main-inspector visual creation/editing, visibility, soft deletion and visual/tag ordering. `bot/src/features/customization/media-service.js` owns Telegram document upload, D1 media-reference delivery and the public image route. Tag normalization/upsert and government-marker synchronization live with these operations; category cleanup is supplied by `category-maintenance.js`, achievement evaluation remains an injected Worker dependency, and equipment reconciliation is supplied by `visual-equipment-service.js`.
- `bot/src/features/customization/catalog-service.js` owns authenticated full/lite catalog reads, account-scope resolution, role-based item visibility, active discount pricing and personal/territory inventory aggregation. Treasury manager lookup, role resolution, territory manager rows, marker setup from `visual-equipment-service.js`, category cleanup from `category-maintenance.js` and discounted-price calculation are injected through Worker composition.
- `bot/src/features/customization/visual-equipment-service.js` owns `visualHasTag`, `ensureFirstCityMarker`, `territoryCanUseVisual` and `reconcileTerritoryVisualEquipment`. It keeps the territory/government type and inventory-ownership rules in one place, selects a deterministic first marker, and restores an achievement marker when an equipped marker becomes unavailable. Worker composes the service for HTTP handlers, Telegram inventory, purchases, achievements and membership/ownership lifecycle handlers.
- `bot/src/features/customization/category-maintenance.js` exports `cleanupCustomizationCategories`, the shared D1 maintenance helper used by world-schema initialization, catalog reads and admin writes. It removes tags that no active visual references by comma-separated category tag or `category_id`, then compacts the remaining `sort_order` values while preserving the database-defined order.
- `bot/src/features/customization/city-appearance-service.js` owns the authenticated `GET` and `POST /api/customization/city` handlers. It assembles territory marker/banner data and available marker inventory, and validates manager changes to markers, banner colors and gradients. Authorization, D1 initialization, the shared `visualHasTag` helper, manager rows and JSON responses are injected from Worker.
- `bot/src/features/customization/purchase-service.js` owns the authenticated visual purchase endpoint, discounted purchase-price snapshot, personal/territory debit, inventory grant, `gem_spend_log` write, banker/manager receipts and post-purchase marker/achievement checks. The marker initializer is supplied by `visual-equipment-service.js` through Worker composition; the API route is dispatched by `http/router.js`; Worker supplies the `ctx.waitUntil` runtime contract.
- The app shell supplies `apiErrorMessage`, `safeCaughtError`, `useAnimatedClose`, `IconButton`, `Field`, `readImageData`, `GemHex` and `MinecraftText` through the `ui` adapter. Root navigation still owns screen selection and supplies `initData`, profile, role, territory list and global toast callback.

## API and event contracts

The catalog read is implemented by `bot/src/features/customization/catalog-service.js`; `http/router.js` owns route dispatch, while Worker injects authorization, treasury scope, role, category maintenance and pricing dependencies.

The module retains the existing API operations:
- `GET /api/customization?account=...` for the full inventory/catalog view and personal/treasury account scope;
- `GET /api/customization?territoryId=...` to include the selected territory's profile inventory and appearance data for an authorized manager or member. The backend ignores the legacy `scope=profile` query parameter still sent by the territory-management UI;
- `GET /api/customization?lite=1&account=...` to refresh only account balance after `voxygen:currency-changed`;
- `POST /api/achievements/recheck` for the main inspector;
- `POST /api/customization/items` to create a visual;
- `PATCH /api/customization/items/:id` to edit a visual;
- `POST /api/customization/items/visibility` to change catalog visibility;
- `POST /api/customization/items/reorder` and `POST /api/customization/tags/reorder` for ordering;
- `GET /api/customization/city?territoryId=...` to read an ordinary territory's manager appearance or a government territory's banner and award placements for the main inspector. Marker inventory is returned only for ordinary territories;
- `POST /api/customization/city` to update an ordinary territory's marker/banner or a government territory's banner (main inspector only; marker fields are rejected). Both routes delegate to `bot/src/features/customization/city-appearance-service.js`;
- `POST /api/customization/city/award` to place/remove territory awards. Ordinary territories remain manager-only; government-territory placement is main-inspector-only.
- `POST /api/customization/purchase` to purchase an item. The route delegates to `bot/src/features/customization/purchase-service.js`.

## Marker image asset contract

- The source canvas for a «Метка» visual is **216 × 240 px (9:10, portrait)**.
- The upload pipeline treats the exact color **#D0D0D0 (RGB 208, 208, 208)** as the transparency key: pixels with all three RGB channels exactly equal to 208 have their alpha set to 0 before the image is encoded as PNG.
- Near shades are not treated as transparent. Artwork should therefore use the exact key color for every background pixel intended to be removed; anti-aliased edge pixels in other shades remain visible.
- The shared visual-image upload helper applies this transparency-key processing to uploaded visuals, not only to one tag. It preserves aspect ratio and limits the longest image edge to 1536 px.
- The current backend validates the image data URI and encoded payload size; it does not independently enforce the 216 × 240 source dimensions. Treat 216 × 240 as the asset-authoring standard, not a server-side validation guarantee.

## Image delivery

- The authenticated catalog response keeps the legacy `image_data` response field as an absolute image-route URL for catalogue and inventory rendering. D1 does not store image bytes in `customization_items.image_data`.
- Territory map markers use `GET /api/customization/items/:id/image`. The territory read service returns this URL as `marker_url`; the image service intentionally serves already-equipped visuals even when their catalogue entry is hidden or inactive.
- The image route is public because marker images are embedded in the public territory/map payload. It reads the visual's Telegram `file_id` from `customization_item_media`, calls Bot API `getFile`, downloads the original document through the server-side Telegram file endpoint and applies CORS, content-type, cache and `nosniff` headers. The token-bearing Telegram download URL is never returned to the client.
- Do not remove this route while territory read responses continue to reference it.

## Telegram visual media storage

- Main-inspector visual uploads are normalized by the existing client image pipeline to PNG (including the existing #D0D0D0 transparency-key behavior and 1536 px maximum edge), then sent to the same `SCREENSHOT_STORAGE_CHAT_ID` channel as Telegram documents using `sendDocument`.
- The document is intentionally not sent with `sendPhoto`: Telegram retains the original PNG file rather than generating a photo rendition.
- D1 stores only Telegram references and metadata in `customization_item_media`: `file_id`, `file_unique_id`, `chat_id`, `message_id`, MIME type, filename, size and timestamp. `customization_items.image_data` remains NULL.
- Editing a visual without selecting a new image preserves its existing Telegram media reference. Selecting a replacement uploads a new document and atomically replaces the D1 reference; the old Telegram channel message is intentionally left in place.
- Hiding a visual does not affect its media. Soft-deleting a visual removes its D1 media reference in the same batch as inventory cleanup and deactivation; the Telegram channel message is not deleted and is no longer reachable through Voxygen.
- User screenshot upload, moderation, retention and media-message tracking are unchanged.

## Category maintenance

- `cleanupCustomizationCategories(env)` reads the category rows and checks each against active customization visuals.
- A category remains when an active visual references its normalized comma-separated `categories_text` tag or its `category_id`. References from inactive visuals do not keep a tag alive.
- Unused categories are deleted. The remaining categories are then ordered by `sort_order`, `created_at` and name and assigned compact zero-based `sort_order` values in that same order.
- The helper is shared by world-schema initialization, catalog reads and admin writes. Database errors are allowed to propagate to the existing caller rather than being silently treated as a successful cleanup.

## Territory appearance API

- The read endpoint requires an authenticated manager for an approved ordinary territory. For an approved government territory, only the main inspector may read its banner settings and complete award inventory; marker inventory is not returned for government territories.
- The write endpoint keeps the owner/manager rule for ordinary territories. Government-territory banner updates are main-inspector-only, and any `markerItemId` field is rejected for a government territory. Banner colors and gradient presets are restricted to explicit allowlists.
- Award placement remains manager-only for ordinary territories. The main inspector may place/remove awards on government territories; the four-slot limit and ordered slot compaction remain unchanged.
- In the main-inspector government-territory editor, changing banner color preserves the currently selected gradient template; a color change must not randomize the banner pattern. The editor exposes only banner color and award placement, with no marker inventory or marker editing. Ordinary territory appearance behavior remains governed by the owner/manager editor.
- A selected marker must be an active, non-government visual tagged `метка` and available through the territory, the requesting manager, a resident, or a territory manager. Sending an empty marker ID clears the selection.
- Marker and banner fields are written through the existing `city_customization` upsert. Omitted fields retain the previous partial-update behavior; the route request/response contract is unchanged.
- The upsert itself rechecks that the actor is still a verified owner/manager of the approved non-government territory. If the role is revoked between the initial authorization check and the write, the statement changes no rows and the API returns `403` rather than persisting stale authorization.

## Visual equipment lifecycle

- `visualHasTag` performs the shared category/tag match using the category name and comma-separated tags.
- `ensureFirstCityMarker` keeps a valid equipped marker when possible. Otherwise it clears an inactive, wrong-type or inaccessible marker and chooses the earliest eligible ordinary marker from city/member/manager inventory, ordered by acquisition time, visual sort order and item ID.
- Government territories never borrow ordinary inventory; their equipped marker must be an active visual with `government_marker=1`.
- `territoryCanUseVisual` requires an approved territory, an active visual, a matching government/ordinary type, the requested tag and inventory ownership by the territory or its owner/manager/member.
- `reconcileTerritoryVisualEquipment` keeps a valid marker or falls back to the earliest territory-owned `метка` tagged `за достижение`. It does not create a `city_customization` row when none exists.
- Worker invokes reconciliation after membership, ownership and inventory changes and injects marker setup/reconciliation into catalog, purchase, achievement, admin and Telegram-inventory services.

## Territory visual achievements

- Achievement conditions support residents, spent gems, inspector score, player score, approved screenshots, comments and distinct active visuals in the territory inventory. Blank conditions are ignored; at least one condition must be specified for an achievement to be eligible.
- Requirement input is validated when a main inspector creates or edits a visual: count values are non-negative integers, score values are between 0 and 10, and out-of-range values are rejected with a field-specific response.
- Territory progress uses only visuals owned by that territory for the visual-count condition; personal inventory items owned by residents/managers are not counted.
- When every configured condition is met, the service idempotently adds the visual to `city_items` and records `achievement_awards`. It repairs a missing territory-inventory row even if the award ledger already exists.
- Achievements are evaluated in passes. A newly granted visual may satisfy the visual-count condition of another achievement, which can unlock in the same evaluation cycle.
- A new reward triggers the first-marker setup when applicable and notifies the territory founder. Notification delivery is best-effort and does not undo the award.
- `POST /api/achievements/recheck` remains main-inspector-only and returns checked, skipped, awarded and error counts for approved territories.

## Main-inspector Telegram visual inventory commands

- The existing webhook dispatch order is unchanged: visual-inventory commands are considered only after the account-deletion lock check and after personal withdrawal/banker commands; the dispatcher still gates them to the main inspector.
- Commands support target-first and visual-first forms. A leading minus before a visual name removes it; otherwise the visual is granted. The longest exact visual name wins to avoid shorter-name suffix collisions.
- Targets resolve against approved territories and the user directory. An exact territory name takes precedence over a same-spelled player nickname; ambiguous recipients are rejected.
- Territory grants/removals reconcile equipped territory visuals and reevaluate achievements; grants also ensure the first city marker. Personal removals reconcile the affected territories, while personal grants retain the account-deletion-lock guard.

## Telegram banker visual discounts

- Discount commands are accepted only from the configured banker in a private chat; the treasury Telegram handler validates the sender and delegates the command to the customization feature.
- The customization handler accepts exact visual names and category/tag names, or `Все` for every active visual. It supports setting a percentage and decreasing an existing percentage by percentage points for a minute/hour duration.
- `visual_discount_operations` reserves each Telegram `update_id`; the applying transition, discount changes and terminal state are committed through one D1 batch. A replay does not apply the command twice.
- `customization_discounts` stores the current percentage, expiry and updater. Expired discounts are not reduced, while a decrease that reaches zero removes the row.

## Purchase notifications

- Every completed visual purchase (personal balance or territory treasury) sends its purchase receipt to the configured banker via `BANKER_TELEGRAM_ID`; the main inspector is not the purchase-notification recipient.
- The banker receipt includes the buyer's copyable Minecraft nickname, Telegram contact/ID, purchased visual, price and payment source.
- If the purchase is charged to a territory treasury, opted-in founders/mayors also receive the separate territory-expense notice, excluding the buyer. Personal-balance purchases do not send territory expense notices.
- Notification delivery is best-effort and cannot roll back a completed purchase.

Existing Telegram init-data headers, payloads, role-dependent controls, account-scope request version guards, loading/error handling and toast behavior are preserved.

## Invariants

- Main-inspector controls remain role-gated; ordinary users retain the same catalog and purchase flow.
- Treasury choices are limited to territories where the viewer is owner/manager. If a request explicitly selects a treasury that is no longer available to the viewer, the API rejects it instead of silently charging the personal balance.
- Treasury purchases recheck the buyer's verified account, current owner/manager relationship and approved-territory status inside the same D1 statement that debits the treasury; a role revoked after the initial scope lookup cannot authorize the purchase.
- A slower response for an old account scope cannot replace data for the newly selected scope.
- The `voxygen:currency-changed` event refreshes only the currently selected account balance.
- Color palette values, color-dot dimensions and visual editor field semantics remain unchanged.
- Catalogue images remain embedded as `image_data` data URIs; map markers load through the dedicated image route, including already-equipped hidden/inactive visuals.

## Regression coverage

`tests/customization-ui.test.js` checks the module boundary, account-scope and stale-response guards, API routes/payloads, purchase and editor operations, palette sharing and event refresh behavior. `tests/government-territory-appearance-ui.test.js`, `tests/customization-city-appearance.test.js` and `tests/territory-award-placement-service.test.js` cover the main-inspector government-territory banner/award boundary and the absence of marker editing. `tests/telegram-visual-inventory.test.js` covers inspector grant/removal dispatch, target resolution, territory-vs-player precedence, deletion-lock behavior and side-effect wiring. Existing theme and award UI contract tests also load the extracted customization/palette modules where they verify the shared styling contracts.
