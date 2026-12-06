# External integration map

**Status:** current implementation map  
**Updated:** 2026-12-05

This document inventories the external systems that Voxygen depends on at runtime or during publication. It is an index of integration boundaries, not a replacement for the detailed feature and operations contracts linked below.

## Runtime topology

| System | Direction | Voxygen responsibility | Configuration / trust boundary |
|---|---|---|---|
| Telegram Mini App / WebApp SDK | Telegram client → frontend | Opens the app, supplies signed Init Data and WebApp identity/presentation context | BOT_TOKEN is server-side; frontend identity fields are presentation-only. Backend verifies Init Data in bot/src/auth/telegram.js |
| Cloudflare frontend Worker | Browser → frontend Worker | Serves the built Vite dist/ assets | wrangler.jsonc; public Worker hostname is configured in src/config/api.js |
| Cloudflare backend Worker | Frontend and Telegram → backend | API, authentication, business logic, webhook ingress and scheduled work | bot/wrangler.toml; Worker secrets and server-side authorization |
| Cloudflare D1 | Backend Worker ↔ database | Persistent user, territory, settings, event, inventory and operational data | Binding DB; schema is initialized by runtime initializers/migrations, not by treating bot/schema.sql as a full production schema |
| Cloudflare map-assets Worker | Browser → static assets | Serves public manifest, preview and versioned Deep Zoom tiles | MAP_ASSETS_BASE in src/config/api.js; no private credential is sent by the browser |
| GitHub Actions | Backend → map pipeline; repository CI | Accepts map publication dispatch and builds/publishes map assets; validates source changes | Separate MAP_PIPELINE_GITHUB_TOKEN for dispatch; map-assets repository Actions secrets for deployment |
| GitHub Releases | Backend/pipeline ↔ source storage | Holds original uploaded map images as temporary pipeline handoff assets | GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO, GITHUB_RELEASE_TAG; source assets are retained to protect queued jobs |

The frontend and backend Worker hostnames are not interchangeable. API_BASE points to the backend API; MAP_ASSETS_BASE points to the public map-assets Worker. The frontend bundle contains these public addresses, never D1 credentials or GitHub tokens.

## Telegram integrations

### Mini App authentication

The frontend sends Telegram Init Data to protected backend routes using the established request header or body contract. The backend validates the signed data and freshness; it does not trust a client-supplied role or initDataUnsafe as authorization. See [SECURITY_MODEL.md](./SECURITY_MODEL.md), [PROFILE_LOADING.md](./features/PROFILE_LOADING.md) and [USER_SETTINGS.md](./features/USER_SETTINGS.md).

### Webhook ingress

Telegram Bot API updates enter POST /api/webhook and are authenticated with X-Telegram-Bot-Api-Secret-Token, not Mini App Init Data. The Worker secret TELEGRAM_WEBHOOK_SECRET must match the secret_token configured with Telegram's setWebhook. The handler fails closed if the secret is missing/malformed or does not match. See [TELEGRAM_WEBHOOK.md](./features/TELEGRAM_WEBHOOK.md) and the [operations registration procedure](./OPERATIONS_GUIDE.md).

### Outbound Bot API

Feature services use the shared client `bot/src/telegram/api.js`. Its `telegram` helper sends JSON Bot API requests, `telegramMultipart` sends `FormData` without overriding the multipart boundary, and `telegramFile` downloads a validated Telegram `file_path`. All three read `BOT_TOKEN` and construct token-bearing URLs inside this module; feature services must not construct Bot API or file URLs themselves.

JSON and multipart helpers return the HTTP Response and parsed JSON payload; the file helper returns the raw Response for binary streaming/caching. The client does not implement a universal retry policy. Delivery semantics belong to the calling workflow:
- notifications and post-purchase/member notices are best-effort and must not roll back a completed D1 mutation; territory/event recipients with active account-deletion locks are filtered before delivery;
- event reminders and pending invitation notifications have their own persisted claim/retry/backoff lifecycle; the D1 claim for a resident invite repeats the recipient deletion-lock check immediately before Telegram delivery;
- callback handlers acknowledge failures according to the webhook contract.

Sticker/award delivery also uses Telegram's file APIs and preserves a metadata snapshot for already-issued awards, so removing a source pack does not break existing awards. Banker visual-discount commands are delegated to `bot/src/features/customization/telegram-discounts.js`; their idempotency ledger has D1 triggers that reject writes by an account under deletion. See [TELEGRAM_NOTIFICATIONS.md](./features/TELEGRAM_NOTIFICATIONS.md), [TERRITORY_AWARDS_STICKER_DELIVERY.md](./features/TERRITORY_AWARDS_STICKER_DELIVERY.md) and [EVENTS_CALENDAR.md](./features/EVENTS_CALENDAR.md).

## Map publication integrations

Map publication is a multi-system workflow:

1. The frontend sends the original square PNG/JPEG/WebP to backend POST /api/map.
2. The backend streams the upload into a GitHub Release Asset in CounterBoard/Voxygen-map-storage, using GITHUB_TOKEN.
3. The backend dispatches publish-map.yml in CounterBoard/Voxygen-map-assets with MAP_PIPELINE_GITHUB_TOKEN.
4. The pipeline downloads the immutable source asset (using MAP_SOURCE_GITHUB_TOKEN when the source repository is private), validates and generates the manifest, preview and Deep Zoom tiles, then publishes static assets to the map-assets Worker.
5. The frontend reads the public manifest and switches maps only after the expected mapVersion and preview have been validated.

The backend writes the source URL/content type to D1 only after GitHub accepts the workflow dispatch. Recent source assets are retained for 48 hours so queued jobs can still download them. A successful dispatch is not proof that the pipeline or Worker deployment has completed. See [WORLD_MAP_PUBLICATION.md](./features/WORLD_MAP_PUBLICATION.md), [WORLD_MAP.md](./features/WORLD_MAP.md) and the [operations guide](./OPERATIONS_GUIDE.md).

## Minecraft identity and skin providers

bot/src/features/users/skin-service.js owns the provider sequence and validates every accepted texture identifier.

| Provider | Purpose | When queried |
|---|---|---|
| GeyserMC API (api.geysermc.org) | Resolve Bedrock/Xbox gamertag to XUID, then XUID to skin texture | First for Bedrock/Xbox identity |
| Minecraft Services (api.minecraftservices.com) | Official Java profile name lookup | First Java profile lookup |
| Mojang API (api.mojang.com) | Additional official Java profile name lookup endpoints | After the Minecraft Services endpoint |
| Mojang session server (sessionserver.mojang.com) | Resolve the official Java profile's texture property | After a Java UUID is found |
| PlayerDB (playerdb.co) | Cached Java profile and skin fallback | If official name lookup does not conclusively confirm the name is missing |
| Ashcon (api.ashcon.app) | Secondary Java skin fallback | If PlayerDB has no valid texture |
| MCProfiles (mcprofiles.me) | Last-resort Java profile/explicitly labelled archive fallback | After other Java lookup paths; also allowed after definitive official 404s |
| mc-heads.net | Render a validated texture ID as an avatar image | Used to construct the frontend avatar URL; it is not an identity lookup source |

The service accepts only validated texture IDs from trusted Minecraft texture URLs or validated hashes. MCProfiles results must match the requested username; archive results are explicitly non-authoritative. A transient lookup failure preserves a previously cached valid texture. Provider diagnostics intentionally omit player nicknames, XUIDs and UUIDs. The lookup is scheduled in the background from profile reads where a Cloudflare execution context is available, so /api/me does not wait for the full provider chain.

These provider requests use the service's fallback sequence and catch network/response failures; there is no shared external-provider retry queue. Skin refresh eligibility is governed by the stored check timestamp. See [PROFILE_LOADING.md](./features/PROFILE_LOADING.md) for the exact sequence and regression coverage.

## Frontend asset delivery

- Google Fonts are requested by the app shell for Manrope and Inter. They are presentation enhancements; the app's local CSS/font fallback remains responsible for layout.
- Theme tokens, application CSS, bundled assets and the React/Lottie runtime are built into the frontend bundle. They are not server-side integrations and do not receive Voxygen secrets.
- src/config/api.js is the canonical owner of the two public Worker base URLs. Do not scatter alternate API or map hostnames through feature components.

## Operational rules

- Store all tokens and webhook secrets in the owning Cloudflare Worker or GitHub Actions secret store; never in frontend source, documentation, PR descriptions or logs.
- Keep GITHUB_TOKEN (Release Asset storage operations) separate from MAP_PIPELINE_GITHUB_TOKEN (Actions dispatch).
- Do not weaken Telegram Init Data verification or webhook secret validation to work around an upstream failure.
- Distinguish upstream API acceptance from completion of asynchronous work: Telegram delivery, GitHub workflow dispatch, map generation and Cloudflare deployment are separate outcomes.
- The repository CI and Wrangler dry-run do not prove live Telegram, GitHub, D1 or Cloudflare production connectivity. Use the authorized smoke-test steps in [OPERATIONS_GUIDE.md](./OPERATIONS_GUIDE.md).

## Source ownership

| Integration concern | Implementation |
|---|---|
| Public frontend endpoints | src/config/api.js |
| Telegram Mini App bootstrap | src/main.jsx |
| Telegram Init Data verification | bot/src/auth/telegram.js |
| Telegram webhook guard and dispatch | bot/src/telegram/webhook.js, bot/src/http/router.js |
| Outbound Telegram Bot API and file transport | bot/src/telegram/api.js |
| Telegram notifications | bot/src/telegram/notifications.js |
| Minecraft skin providers | bot/src/features/users/skin-service.js |
| Map upload and GitHub orchestration | bot/src/features/world-map/publish-service.js |
| Legacy map read endpoint | bot/src/features/world-map/read-service.js |
| Map asset generation/publication | CounterBoard/Voxygen-map-assets |
| Source image storage | CounterBoard/Voxygen-map-storage |
