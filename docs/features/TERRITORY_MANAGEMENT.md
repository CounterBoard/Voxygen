# Territory management screen

**Status:** current implementation  
**Updated:** 2026-12-11  
**UI source:** `src/features/territory-management/CityManagementProfile.jsx`  
**Related editor:** `RecruitmentManagement` (same module)  
**API dispatch:** `bot/src/http/router.js`; **composition root:** `bot/src/worker.js`; **backend handlers:** `creation-service.js`, `read-service.js`, `recruitment-service.js`, `membership-service.js`, `administration-service.js`, `manager-change-service.js` and `manager-change-voting-service.js` under `bot/src/features/territories/`

## Purpose

The territory management screen is used by territory owners/managers to manage the territory name and additional information, residents and manager roles, pending invitations, recruitment settings, banner appearance, equipped marker and award placement. The same screen has a read-only presentation for residents, with the existing option to leave a territory.

## Request groups and contracts

| Action | Request |
| --- | --- |
| Load managers/members/invites for an owner/manager | `GET /api/city/management?territoryId=...` with `X-Telegram-Init-Data`, `cache: no-store` |
| Main-inspector city roster | `GET /api/admin/territories/management?territoryId=...` with `X-Telegram-Init-Data`, `cache: no-store` |
| Main-inspector direct roster mutation | `POST /api/admin/territories/roster` with `{ initData, territoryId, action, telegramId }` or `{ initData, territoryId, action: 'add_resident', identifier }` |
| Load personal/territory inventory | `GET /api/customization?territoryId=...` with the same auth header and no-store cache |
| Generic management updates | Existing POST routes under `/api/admin/territories/*`, `/api/city/*` and `/api/recruitment/contact`; the shared helper sends `{ initData, ...body }` |
| Save banner | `POST /api/customization/city` with `territoryId`, `bannerColor` and a newly selected `bannerGradient` |
| Equip marker | `POST /api/customization/city` with `territoryId` and `markerItemId` |
| Place/remove award | `POST /api/customization/city/award` with `territoryId` and `awardId` |
| Leave territory | `POST /api/city/leave` with `{ initData, territoryId }` after confirmation |
| Demote a founder/mayor | `POST /api/city/demote-manager` with `{ initData, territoryId, telegramId }`; in a two-manager city, the confirmed demotion is applied immediately; larger eligible groups use the existing vote |
| Save recruitment text | `POST /api/recruitment` with territory ID, owner nickname, description, enabled state and selected recruitment username |

The module retains the existing role-specific headers and payloads, including the direct Telegram header on banner, award and leave operations.

Note: the current frontend callsite also sends `scope=profile`, but `catalog-service.js` does not read that query parameter. Territory profile inventory is selected by `territoryId` and the caller's current manager/member relationship; `scope=profile` is a legacy no-op and is not part of the backend contract.

## Ownership and state flow

`CityManagementProfile` owns loaded managers, members, invitations, territory inventory, edit drafts, banner/marker/award mutation queues and local notices/errors. Marker and award selections are applied to the local inventory before network requests; queued POSTs preserve the same order as the user's taps, and a final GET reconciles the optimistic state. Its nested `RecruitmentManagement` editor owns the recruitment description and enabled draft.

The root app continues to supply the shared UI primitives/error helpers through the `ui` adapter and supports three mount modes:
- editable mode for the user's managed territories;
- `readOnly` mode for territories where the user is a resident, including users who also have the inspector or main-inspector role;
- `mainInspectorMode` opened from the main-inspector profile's **Города → Редактировать** action. It reuses the same city-management component but loads only the roster, without requiring the inspector to be a city member or manager.

The module reports successful management changes through `onChanged`, allowing the parent profile to refresh the territory list. The root remains responsible for the overall profile/navigation state.

## Invariants

- Editable controls remain hidden/disabled in resident read-only mode; the resident can still use the existing leave-territory action.
- Inspector status does not hide resident territory cards from the profile. A user who is an inspector and a resident still sees the city's read-only management card and the existing leave-territory action.
- Main-inspector roster mode is protected by the main-inspector authorization guard. It lists current managers and residents, allows direct promotion, demotion and removal, and adds residents by Minecraft nickname, Telegram username (@username or username) or Telegram ID. These operations do not create city invites, Telegram approval messages or manager-change votes. A verified Voxygen account with a confirmed Minecraft nickname is required; ambiguous identifiers fail closed.
- When the main inspector demotes or removes the last founder/mayor, the operation succeeds and leaves the approved territory without an owner. The owner ID and username are cleared, while `owner_input` is set to an empty string (not SQL NULL) to preserve the D1 NOT NULL contract and prevent delayed automatic claiming. Only the main inspector can appoint the next owner through the existing reassignment action.
- Demoting another founder/mayor in a two-manager city is applied immediately after confirmation; with more managers, the existing 24-hour vote applies. Self-demotion is a separate rule: any founder/mayor can immediately demote themselves whenever at least one other founder/mayor remains, regardless of the total manager count. Self-demotion never creates a vote or sends a vote notification. The UI omits the self-demotion button when the user is the territory's only founder/mayor; the API independently rejects that case. If the owner demotes themselves, ownership is transferred atomically to the remaining manager with the earliest `granted_at` (then lowest Telegram ID), and the former owner becomes a resident.
- Member/manager/invite data still refreshes from the same management endpoint after POST operations.
- Banner changes remain optimistic and roll back to the previous color/gradient if saving fails.
- Marker equipment remains scoped to the selected territory inventory and updates optimistically before its save request.
- Award slot changes update the local inventory and success/removal notification immediately. Requests are serialized in click order so rapid clicks are not discarded or applied out of order; the inventory is reconciled from the server after the queue completes.
- If a save fails, the authoritative inventory is reloaded and the error is shown. A server-side 409 still surfaces the four-award limit.
- Recruitment description visibility and publish/hide actions keep their original read-only behavior.
- Existing owner/manager routes, payloads and voting rules remain unchanged. The main-inspector-only roster routes are additive and delegate to membership-service.js; http/router.js retains route dispatch and Worker supplies the composed handlers.

## Regression coverage

`tests/territory-management-ui.test.js` checks the owner/resident mount modes and the main-inspector direct roster mode, plus authenticated reads, mutation payloads, banner rollback, marker/award state changes, serialized saves, recruitment and resident leave. `tests/main-inspector-city-roster.test.js` covers the protected roster reads and direct membership/role operations.


## Backend ownership

- `bot/src/features/territories/creation-service.js` owns the authenticated `POST /api/territories` handler. It preserves Telegram initData verification, the verified Minecraft profile requirement for non-main-inspector users, owner lookup, coordinate/name validation, pending request persistence, inspector notification and cleanup on Telegram delivery failure. Main inspectors still create approved territories directly. Worker composes the handler and injects the existing auth, role, validation, Telegram, formatting and achievement helpers; `http/router.js` owns route dispatch.

- `bot/src/features/territories/settings-service.js` owns the authenticated **renameTerritory**, **saveCityAdditionalInfo** and **updateTerritoryCoords** handlers. Worker composes the settings handlers and injects user/main-inspector authorization, world-schema initialization, manager checks, coordinate validation and JSON responses; `http/router.js` owns the existing HTTP routes.
- Territory rename and additional-info writes repeat the actor's verified owner/manager relationship and approved-territory status inside the UPDATE itself. The additional-info write also rechecks the non-government restriction; a stale authorization result cannot persist a change.
- The manager promotion/demotion initiation handlers are composed in `bot/src/worker.js` and passed to `http/router.js`; the router owns the public method/path declarations. `administration-service.js` owns the resident promotion/demotion workflows; `manager-change-voting-service.js` owns vote recording/finalization and callback processing. Check the current handler wiring before extending these flows.
- bot/src/features/territories/manager-change-service.js owns **applyManagerChange(env, { territoryId, targetId, action, initiatorId })**. Worker creates the service with Telegram delivery, HTML escaping, recruitment-contact cleanup, manager notifications and achievement evaluation injected.
- bot/src/features/territories/manager-change-voting-service.js owns vote eligibility, guarded vote recording, exclusive/stale finalization leases, majority/expiry decisions, application of the approved change, cron expiry sweeps and Telegram vote callbacks. It receives table initialization, **applyManagerChange**, Telegram delivery, territory-manager authorization, formatting and JSON response creation from Worker.
- Vote eligibility is checked twice: the callback performs the user-facing role check, then the vote INSERT rechecks in the same SQL statement that the request is still pending, the territory is approved, the voter is neither initiator nor target, and the voter is still the owner or a row in `territory_managers`. This closes the role-change race between authorization and vote persistence. The approval threshold uses the persisted `required_votes` value (additional approvals beyond the initiator's implicit approval), avoiding a lower threshold when a demotion vote excludes both initiator and target from the eligible voter pool.
- bot/src/features/territories/membership-service.js owns invitation creation/delivery, pending nickname binding and retry, management-data reads, invitation cancellation, resident removal/leave and resident invite callbacks. Notification claims recheck the recipient's account-deletion lock in the same SQL UPDATE immediately before Telegram delivery. Worker injects authentication, world-table initialization, Telegram/JSON helpers, manager lookup, and recruitment/equipment/achievement side effects; `http/router.js` owns HTTP path dispatch; Worker keeps webhook/scheduled composition.
- Invitation creation/cancellation and resident removal recheck the actor's verified owner/manager relationship and approved-territory status inside the D1 write. A resident-leave DELETE also rechecks that the actor is still neither owner nor manager, so a concurrent promotion cannot leave a manager without the expected protection.
- Promotion rechecks the approved territory and target membership. The D1 batch inserts the manager only while membership and verified-account/nickname predicates still hold, then removes membership only if the manager relation exists.
- Ordinary demotion performs the inverse guarded D1 batch: add membership only while the manager relation and verified account still exist, then remove the manager relation only if membership exists.
- Demoting the owner requires a verified next owner who is already a manager. The owner update, manager-role removals and membership restoration remain in one D1 batch; the resulting owner/manager/member state is read back before the operation reports success.
- Promotion/demotion retries remain idempotent where the requested state is already applied. Failed post-write verification returns false; notifications and achievement evaluation run only after the resulting role state is confirmed.
- The Worker continues to export applyManagerChange, claimManagerChangeFinalization, recordManagerChangeVote and isEligibleManagerChangeVoter for existing consumers/tests. It keeps vote initiation routes plus scheduled/webhook dispatch; the voting service owns callback processing and finalization.

## Demotion behavior

For demoting another manager, the confirmation dialog is the final confirmation in a two-manager city: the target is moved from `territory_managers` to `city_memberships` immediately, without a vote. With more managers, the existing 24-hour vote is preserved. Self-demotion is always immediate when at least two managers exist and bypasses vote creation entirely; the backend rejects self-demotion when only one manager exists. The API returns `{ ok: true, immediate: true }` for every immediate path. If an owner demotes themselves, the next owner is selected from the remaining managers by `granted_at ASC, telegram_id ASC` and the ownership transfer, role removal and membership restoration are performed in the same D1 batch.

## Recruitment backend ownership

- `bot/src/features/territories/recruitment-service.js` owns the authenticated POST handlers for saving an advert and changing its contact manager, plus the shared cleanup helper that disables an enabled advert when its selected contact is no longer a manager or loses the matching Telegram username.
- The service receives authentication, recruitment-table initialization, manager authorization/listing, username normalization and JSON response helpers from Worker. `http/router.js` owns the route table. Its legacy GET `/api/recruitment` branch currently has no `getRecruitment` handler injected by Worker; the active advert data is included in the territory read payload. Do not rely on that standalone GET branch until it is wired.
- The save handler preserves selected-contact validation and fallback to the first manager with a Telegram username. The contact-change handler continues to require both the requesting user and selected contact to be managers, a Telegram username on the selected account, and an existing advert.
- Both recruitment writes revalidate the requesting manager at commit time; contact changes also revalidate the selected contact as a verified manager with a current Telegram username.
- Contact cleanup remains best-effort at its existing call sites; owner/manager transitions and account cleanup retain their existing ordering and error handling.
- Regression coverage lives in `tests/territory-recruitment-service.test.js`; existing UI and route-auth tests continue to protect the public endpoint contracts.


## Inspector rating request backend ownership

- `bot/src/features/territories/feedback-service.js` owns the authenticated `POST /api/request-inspector-rating` handler and sends the existing request to the configured inspector chat plus every inspector account, de-duplicating recipients.
- `http/router.js` retains the HTTP route and delegates to the feedback handler composed by Worker, which injects user authorization, Telegram delivery, username/HTML formatting and coordinate parsing/formatting helpers.
- The handler continues to require an approved territory and a current founder/mayor, uses the selected recruitment contact when available, and reports partial Telegram delivery counts. It does not write to D1 or alter rating data.


### Атомарная замена приглашений

При замене действующего приглашения отмена старой записи и создание новой выполняются одним D1 batch. Проверки блокировок аккаунтов получателя и приглашающего повторяются непосредственно в SQL; при конфликте блокировки весь batch откатывается, сохраняя прежнее приглашение.


## Add-territory modal and mobile keyboard

The **Добавить территорию** dialog tracks the visible browser viewport through `window.visualViewport`, including viewport resize and scroll events. This is required in Telegram's Android WebView, where opening the on-screen keyboard reduces the visible area without reliably updating `100vh`/`100dvh`. The overlay is positioned against the current visual viewport; it keeps a 15 px gutter on every side, and the dialog's maximum height is the visible viewport height minus 30 px. If the form still exceeds that space, its content scrolls inside the dialog. The visual-viewport listeners are removed when the dialog unmounts. Regression coverage is in `tests/territory-management-ui.test.js`.
