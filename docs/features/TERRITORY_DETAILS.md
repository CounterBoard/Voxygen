# Territory detail screen

**Status:** current implementation  
**Updated:** 2026-12-06  
**UI source:** `src/features/territory-details/TerritoryDetail.jsx`  
**Child features:** `TerritoryScreenshotsPanel.jsx`, `TerritoryFeedbackPanel.jsx`  
**API dispatch:** `bot/src/http/router.js` — territory, rating, comment and screenshot routes; **backend handlers:** `bot/src/features/territories/read-service.js`, `feedback-service.js` and `screenshots-service.js`

## Purpose

The territory detail screen composes the selected territory's cover, score badges, award display, resident list, screenshots, ratings and reviews. It also coordinates detail loading and local overlays such as the resident list, award detail, screenshot lightbox and donation flow.

## Ownership and state flow

- `App.jsx` owns page navigation, the selected territory ID, profile/role state and global notifications. It uses `useTerritories` for the shared summary list, selects `TerritoryDetail` and passes the selected summary record plus callbacks.
- `TerritoryDetail` owns the selected territory's enriched detail state, authenticated detail request, retry/error state, screenshot lightbox selection, resident and award overlays, and local feedback toast. Repeated identical feedback events increment a toast revision, restarting the shared auto-hide timer without leaving stale parent timeouts.
- `TerritoryScreenshotsPanel` owns screenshot upload, compression and deletion behavior. It reports territory updates and opens/closes the parent-owned lightbox through callbacks.
- `TerritoryFeedbackPanel` owns ratings, review creation/moderation and replies. It updates the shared territory detail state through `setTerritory`.
- Shared application primitives and helpers cross the boundary through the explicit `ui` adapter. The feature module does not import `App.jsx`, preventing a reverse dependency and keeping navigation outside the screen.

## Detail loading contract

The screen loads the selected record from `GET /api/territories?detail=:territoryId` using the `X-Telegram-Init-Data` header and `cache: no-store`.

The returned row is normalized before it is merged into the selected summary record. The detail payload includes awards, reviews, screenshots, residents, resident rows and Telegram IDs, managers and manager Telegram IDs, manager count/state, and resident count. Relative screenshot paths are resolved against `API_BASE`; absolute URLs are kept unchanged.

The request is cancelled on cleanup so an old selected territory cannot update the screen after navigation. A retry increments the detail-attempt state and runs the same request again. The last successfully loaded payload is kept in a ref keyed by territory ID so a refreshed summary record does not discard already loaded detail data for the same territory.

## Screenshot transport and moderation

- The browser resizes the longest image edge to at most 1280 px and encodes JPEG at quality 0.70 before upload. The Worker accepts only JPEG and rejects files above 10 MB.
- On ordinary territories, verified residents submit screenshots for founder/mayor moderation; founder/mayor uploads are approved directly. Inspectors retain their direct-approval path.
- Only the main inspector may upload to government territories. Those screenshots bypass Telegram moderation and are stored directly as approved image data, with a post-compression limit of 900 KB.
- The Worker attempts to cache Telegram-hosted screenshot bytes in D1 when the downloaded image is at most 850 KB. If no cache is available, the public image route retrieves the file from Telegram through the shared `telegramFile` transport helper.
- Bot API multipart upload and file download URLs are centralized in `bot/src/telegram/api.js`; the screenshot service receives the helpers through Worker composition.

## Permission and presentation invariants

- Rating remains available only to users with a verified nickname, and the existing inspector/owner distinction is preserved.
- Government territories continue to hide donation and resident-list actions.
- Screenshot authors may delete their own approved screenshots. The main inspector retains global deletion access; founders/mayors may delete screenshots on their own ordinary territories. Upload controls are limited to ordinary-territory owners/managers, residents and inspectors, and to the main inspector on government territories.
- Award slots keep their existing ordering and modal details.
- Child panels keep their existing API routes, Telegram authentication headers, payloads, confirmations and toast callbacks.
- The root app remains responsible for returning to the previous route, including the existing return-to-events flow.

## Regression coverage

- `tests/territory-detail-ui.test.js` protects the root/feature boundary, detail request, stale-request cancellation, payload shape, role checks and adapter contract.
- `tests/territory-screenshots-ui.test.js` protects screenshot upload/delete behavior and confirms the extracted detail screen owns the lightbox.
- `tests/territory-feedback-ui.test.js` protects rating and review behavior and confirms the extracted detail screen composes the feedback panel.

The HTTP router owns method/path matching; Worker constructs and injects the handlers. This is a structural boundary only: it does not change routes, authorization, database schema, rating rules, screenshot policy, territory data shape or intended visual behavior.

## Main-inspector government-territory appearance

The main inspector profile includes a separate appearance panel for every approved government territory. It exposes only **Banner** and **Awards** under **Territory appearance**; marker inventory/equipment and ordinary city-management controls are not exposed.

- Banner color changes use `POST /api/customization/city`; the backend permits the configured main inspector to update banner fields on a government territory and explicitly rejects marker fields.
- Award placement/removal uses `POST /api/customization/city/award`. The placement service permits the main inspector on government territories while retaining founder/mayor authorization for ordinary territories and the existing four-slot limit.
- The profile panel reads the existing customization payload through `GET /api/customization?scope=profile&territoryId=...`. For government territories the response intentionally contains no marker inventory.

Screenshot records in the territory detail payload also include the uploader's current role. This is used to render inspector author nicknames in the Mint/success color without storing a stale role snapshot on the screenshot row.

**Regression coverage:** `tests/customization-city-appearance.test.js`, `tests/territory-award-placement-service.test.js`, `tests/territory-read-service.test.js` and `tests/voxygen-change-request-ui.test.js`.


## Government appearance follow-up (2026-12-07)

- The redundant **Government territory appearance** heading is omitted; each government territory card is identified by its territory name.
- Selecting a banner color always generates a new pattern, including when the same color is selected again. The selected swatch uses an explicit Mint focus ring.
- After a banner update the profile reloads the persisted color/pattern pair. The appearance card also listens for the `voxygen:awards-changed` event so awards granted in the adjacent inspector panel immediately appear in the government-territory award inventory.
