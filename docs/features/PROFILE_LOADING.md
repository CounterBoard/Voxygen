# Telegram profile loading

**Status:** current implementation  
**Updated:** 2026-12-04  
**UI/state source:** `src/features/profile/useTelegramProfile.js`  
**API dispatch:** `bot/src/http/router.js` — `POST /api/me`, `POST /api/profile/claim`; **profile handler:** `bot/src/features/users/profile-service.js`; **nickname claim:** `bot/src/features/users/registration-service.js`; **skin resolution:** `bot/src/features/users/skin-service.js`; **composition:** `bot/src/worker.js`.

## Ownership

`useTelegramProfile` owns the current role and profile, profile loading state/error, request cancellation and deduplication, periodic/visibility refresh, and nickname claim submission. The root app consumes the hook result and passes it to the profile screen.

The backend skin service validates Java nicknames and resolved texture identifiers, checks GeyserMC/Xbox first, then uses official Mojang Java profile endpoints. If the official name endpoints do not resolve a UUID, PlayerDB and then Ashcon are queried only when the official responses do not conclusively confirm that the name is missing (for example, all three endpoints returned HTTP 404). PlayerDB supplies a cached Java profile and texture in one response; Ashcon is the secondary provider if PlayerDB has no valid texture. MCProfiles is the final provider after those fallbacks fail, and is also queried when all official endpoints return 404: in that case PlayerDB/Ashcon are skipped, but MCProfiles may return an explicitly labelled archive fallback. MCProfiles results are accepted only when the returned username matches the requested name and a valid Mojang texture URL/hash is present; historical-name matches and mismatched usernames are rejected. Archived copies are marked non-authoritative in diagnostics. MCProfiles is a last-resort source with documented per-network lookup limits. A valid skin texture ID is extracted from a trusted texture URL or validated hash. The service preserves a previously resolved texture during transient upstream failures and refreshes the cached skin fields in D1. A single 12-second abort budget is shared across GeyserMC and the sequential Java provider fallback chain, so a stalled upstream cannot hold the background refresh indefinitely or consume a separate timeout for every provider. GeyserMC diagnostics now cover both HTTP/transport failures and successful HTTP responses, recording only the lookup stage, host, status and boolean presence of expected fields; missing XUID or texture fields are reported explicitly. Java lookup diagnostics cover name-endpoint host/status and response outcomes, plus session-profile/property/skin outcomes. Diagnostic events deliberately omit the player nickname, XUID and UUID. The router owns method/path dispatch; Worker composes the profile and registration handlers, injects authentication and D1 helpers, and retains surrounding account/territory orchestration. The profile service owns the `getMe` read handler; the registration service owns `claimNickname`. The `/api/me` handler never waits for this multi-provider network lookup: it schedules due skin refreshes with Cloudflare `ctx.waitUntil`, returns the current cached profile immediately, and persists any newly resolved texture in the background. The existing profile refresh cycle (up to 60 seconds) then reads the updated skin fields. When no execution context is available, the handler retains the awaited fallback.

## Profile refresh contract

- The hook sends `POST /api/me` with JSON `{ initData }`, `Content-Type: application/json` and `cache: no-store`.
- A request is aborted after 15 seconds. Requests for the same init data are deduplicated; a request for changed init data aborts the prior one.
- A monotonically increasing request version prevents a stale response or catch handler from changing current profile state.
- Profile refresh runs at mount, when the document becomes visible, and every 60 seconds.
- A successful response maps role, verified/empty profile and nickname state separately. A failed request never falls through to the nickname-claim state.

## Telegram identity changes

The hook initializes its active Telegram ID from the Telegram WebApp user and compares it with the ID returned by `/api/me`. When a previously known ID changes, it invokes the supplied callback. The app shell uses that callback to reset and reload the territory list so data from one account is not kept under another account.

The callback is held in a ref and read at request completion, so it always uses the latest app-level handler without restarting the profile refresh timer.

## Nickname claim

The hook sends `POST /api/profile/claim` with JSON `{ nickname, initData }`. It keeps the current validation and user-facing messages and updates the local profile only after the standard API response parser accepts the result.

## Invariants

- Skin refresh intervals, GeyserMC-first behavior, official-Mojang-first Java lookup, PlayerDB and Ashcon external fallbacks followed by MCProfiles as a final fallback, cache fallback, D1 fields and avatar URL format remain explicit service invariants.
- GeyserMC and Java lookup diagnostics do not change the lookup sequence or persistence behavior; they distinguish Geyser HTTP/transport failures, successful responses missing expected XUID/texture fields, exhausted official Java name lookup, PlayerDB, Ashcon and MCProfiles fallback success/failure or malformed texture response, including MCProfiles archived/non-authoritative results and username matching, session HTTP failure, missing texture property, missing/invalid skin URL and malformed session payload.
- The skin service does not perform authorization, account identity transfer, territory-owner repair or profile route dispatch.

- No authorization, role assignment or persistence rules are moved out of the Worker.
- Request methods, endpoints, payload fields, request timeout, retry cadence and visibility behavior remain unchanged.
- Stale responses cannot overwrite a newer session's state.
- Errors do not authorize nickname claiming; only a successful profile response can produce `needs_nickname`.

## Optional profile accordion mode

The profile has an opt-in presentation mode controlled by the personal `profileAccordionMode` setting from `GET /api/user-settings`. Its default is off, and the setting does not change profile data, roles or permissions. With the mode enabled, the «Покупки» section and each city-management / treasury section become primary disclosures. Each city-management disclosure contains secondary «Основатели/мэры», «Жители», «Оформление территории» and «Набор» disclosures. The treasury disclosure immediately follows the management disclosure for the same city.

`ProfileDisclosure` uses a left-side `ChevronDown`, `aria-expanded` / `aria-controls`, and keeps each disclosure's content mounted from the moment the profile is opened. Content is hidden with the native `hidden` attribute while its disclosure is collapsed. This preserves the previous profile-loading lifecycle: visual, treasury and roster requests start when the profile opens, not individually when each accordion is expanded. The accordion mode only controls visibility and must not defer data loading. Local form state remains mounted across collapse / expansion. The main-inspector award and government-appearance panels remain in their existing layout. The disabled mode keeps the previous flat profile layout.

The option is stored in `user_preferences.profile_accordion_mode`, with a database default of `0` and an additive migration for existing installations. The user-settings service owns persistence; the profile UI only consumes the effective boolean and does not change any city-management API routes, payloads, authorization or financial-operation behavior. See [USER_SETTINGS.md](USER_SETTINGS.md) for the settings request contract.

## Regression coverage

`tests/profile-loading-ui.test.js` verifies the hook boundary, request contracts, timeout/cancellation/deduplication, role/status mapping, identity-change callback and nickname claim behavior. `tests/user-skin-service.test.js` covers Java name-endpoint fallback, PlayerDB skin extraction, Ashcon fallback after PlayerDB failure, MCProfiles current and archive fallback extraction, rejection of historical/mismatched profiles, suppression of external fallbacks after confirmed official not-found, malformed provider texture data, UUID-to-session texture extraction, missing profile/texture data, malformed session payloads, Geyser resolution, successful-but-incomplete Geyser responses and cache reuse.
