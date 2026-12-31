# QA-4 — Local Telegram Authentication and Role Fixture Contract

**Status:** documentation contract / proposed implementation boundary.  
**Scope:** deterministic synthetic identities and server-derived roles for isolated visual QA.  
**Production changes:** none. No auth bypass, test headers, role overrides, database changes, secrets, or Worker changes are authorized by this document.

## 1. Purpose and non-goals

QA-4 defines how future local visual-QA fixtures can exercise the existing authentication and authorization paths without real Telegram accounts or production credentials.

It does not introduce a second authentication system, relax permissions, create a global manager role, modify role semantics, or authorize browser captures before the isolation gates in QA-1 through QA-3 pass.

## 2. Verified authentication contract

Source: `bot/src/auth/telegram.js`.

The current `verifyInitData(initData, botToken, now)` implementation:

1. rejects missing init data or token;
2. parses Telegram WebApp init data and requires `hash`;
3. removes `hash`, sorts remaining key/value pairs, and constructs the newline-delimited data-check string;
4. derives the WebApp secret using HMAC-SHA256 with `WebAppData` and the supplied bot token;
5. calculates and compares the HMAC hash;
6. validates `auth_date`: positive safe integer, no more than 60 seconds in the future, no older than 24 hours;
7. requires and parses the signed `user` JSON.

`getCurrentUser(request, env)` reads init data from JSON body `initData`, `X-Telegram-Init-Data`, or URL query `initData`, then validates it with `env.BOT_TOKEN`. It returns the signed user data plus initData, or null.

**Important:** these are existing transport inputs, not permission to add a test-auth header. The QA runner must use the same signed init-data path and must not add an unsigned identity or role shortcut.

## 3. Synthetic signed init data

Future fixture signer requirements:

- Generate synthetic numeric Telegram IDs reserved exclusively for the local fixture set. Never reuse real Telegram IDs, usernames, profile data, or production exports.
- Use a local-only fake `BOT_TOKEN`, supplied only to the isolated local Worker and fixture signer.
- Generate the canonical data-check string and HMAC exactly as the existing verifier expects; use the real verifier as the acceptance oracle.
- Generate `auth_date` within the verifier's current acceptance window. For deterministic unit tests, test `verifyInitData` with its explicit `now` argument; for the request-level `getCurrentUser` path, keep fixture time valid relative to the runtime clock unless a separately reviewed clock seam is introduced.
- Keep signed init data in memory only. Never write it to screenshots, logs, traces, test reports, committed fixtures, or CI artifacts.
- Fail closed if the local token is missing, if production credentials are detected, or if the selected runtime is not positively identified as local.
- Do not use production BOT_TOKEN, real Telegram API calls, or an external Telegram identity to produce fixtures.

The fixture signer is not implemented. This contract does not authorize changing production auth code to support fixtures.

## 4. Server-derived role model

Source: `bot/src/auth/permissions.js`.

Application role is derived by `getRoleByTelegramId`:

| Application role | Existing derivation |
|---|---|
| `main_inspector` | Signed user ID matches local `INSPECTOR_CHAT_ID`, or configured non-numeric username matches |
| `inspector` | Matching row exists in `inspectors` |
| `user` | Otherwise |

Territory relationship is separate from application role:

- founder/owner: approved `territories.owner_telegram_id` matches the signed user ID;
- manager: matching `territory_managers` row for an approved territory;
- resident: matching `city_memberships` row.

Do not collapse these relationships into a client-selected or global `manager` role. Do not infer founder/manager/resident status from the Telegram profile, UI state, fixture label, or request body.

`requireUser` verifies init data, initializes world tables, and checks `account_deletion_locks`. `requireVerifiedUser` additionally requires a verified user row with a non-empty Minecraft nickname. `requireMainInspector` checks the configured main-inspector identity. These gates must remain active in local QA.

## 5. Fixture identity and relationship catalogue

Use independent synthetic IDs and explicit fixture metadata. Suggested logical actors:

| Fixture actor | Required local setup | Expected application role / relation |
|---|---|---|
| `qa_user` | Signed user; no inspector row; no main-inspector match | `user`, no territory relationship |
| `qa_verified_user` | Signed user + verified local user row with synthetic Minecraft nickname | `user`, verified |
| `qa_founder` | Signed user + approved territory owner relation | `user` plus founder/owner relation |
| `qa_manager` | Signed user + approved territory manager row | `user` plus manager relation |
| `qa_resident` | Signed user + city membership row, not owner/manager | `user` plus resident relation |
| `qa_inspector` | Signed user + local inspectors row | `inspector` |
| `qa_main_inspector` | Signed user + local-only `INSPECTOR_CHAT_ID` match | `main_inspector` |

A single actor may hold more than one territory relationship only when the real product model permits it and the fixture is explicitly documenting that case. Keep baseline actors separate so screenshots and permission tests remain unambiguous.

The existing code permits a territory manager to be established through ownership or `territory_managers`; the fixture must use approved territories because `isTerritoryManager` checks approved status.

## 6. Permission and state coverage

Fixture packs should cover only source-confirmed UI states and real permission paths:

- unverified user versus verified user;
- ordinary user versus founder/manager versus resident;
- inspector versus main inspector;
- government territory versus ordinary territory where the relevant screen has that distinction;
- owner/manager actions and read-only resident states;
- review/rating/screenshot permissions where those endpoints enforce them;
- account deletion lock as a negative authorization state, seeded only in disposable local D1.

Do not assume all screens expose all roles. Link each fixture to the route and backend authorization gate it is intended to exercise. Frontend hidden controls alone do not prove authorization: negative requests must verify the Worker returns the expected denial.

Account deletion and Telegram-ID transfer policy remain in PR #283 and are out of scope here. A deletion-lock fixture is only a disposable QA state; do not copy, alter, or test real account-cleanup data as part of this visual-QA contract.

## 6.1 Route-to-actor coverage requirement

Use the complete dispatch inventory and conservative QA route policy in QA-3 §7.3 as the route catalogue. For every route that reaches authentication or authorization, record:
- the required signed synthetic actor;
- application role (user / inspector / main_inspector) and any separate territory relation (founder / manager / resident);
- expected positive authorization case;
- at least one negative actor or missing-relation case;
- whether the route is read-only, writes disposable D1, emits a local outbox event, or is excluded.

Do not infer role coverage from UI visibility. In particular, cover the profile/territory read routes separately from admin writes, membership actions, inspector management, screenshots, ratings/comments and treasury. Routes classified DENY BY DEFAULT or ADAPTER / EXCLUDE in QA-3 §7.3 remain unavailable until their own adapter/scope is approved. No test fixture may turn an excluded route into a public QA route.

## 6.2 Administrative, membership and finance authorization scenarios

QA-3 §7.4.2 is the current handler-level route catalogue for administrative and mutation paths. The synthetic actor matrix must explicitly cover:
- main inspector: inspector list/add/remove, managed-user list/add/update/delete, territory roster/management, award administration, inspector-only territory deletion and achievement recheck;
- territory founder/manager: invite, resident removal/leave, promotion/demotion voting, owner/manager changes and city treasury access;
- resident: own profile/settings, membership actions permitted by the service, personal balance and permitted purchase flows;
- inspector vs main inspector: verify that inspector authority does not implicitly grant main-inspector routes;
- founder vs manager vs resident: model these as separate territory relationships, not interchangeable global roles.

For each mutation route, test both the authorized actor and a negative actor, plus missing territory relationship, deletion-locked actor/target, stale target, and duplicate/replay cases where applicable. A route returning a UI control or a visible admin panel is not proof of server authorization.

Routes classified ADAPTER / EXCLUDE or DENY BY DEFAULT in QA-3 must not be added to the allowlist merely to improve screen coverage. Treasury, purchase, award notification, account deletion and territory deletion remain explicit opt-in synthetic scenarios only.

## 6.3 Diagnostics and global-administration actors

QA-3 §7.4.3 confirms `GET /api/admin/diagnostics/d1` is a read-only main-inspector route and `GET /api/admin/global-settings` is a separate settings read that runs its table initializer. Cover both with a signed synthetic main-inspector actor; verify an ordinary inspector and a regular user are rejected. Keep global-settings writes, FAQ/home-feature updates and catalogue administration in named synthetic write scenarios only. Do not equate access to the diagnostics route with authorization for destructive administration.

## 6.4 Membership and appearance route coverage

QA-3 §7.4.2–§7.4.3 now distinguishes read and mutation paths for city management:
- `GET /api/city/management` is a relationship-scoped read after world initialization;
- `POST /api/city/invite`, invite cancellation, resident removal and leave are separate mutations;
- manager promotion/demotion may create voting workflows and Telegram callbacks;
- `GET /api/customization/city` requires founder/manager or main-inspector authority depending on government territory;
- city appearance updates and award placement are writes with visual ownership/slot constraints.

Cover founder, manager, resident and main-inspector combinations independently. Include unauthorized actor, wrong-territory relation, government-territory restriction, deletion lock and duplicate invite/membership cases. The main inspector's administrative roster operation is not equivalent to a resident's own membership operation.

## 6.5 Events, feedback, recruitment and webhook actor coverage

QA-3 §7.4.4 adds these authorization invariants to the synthetic actor matrix:
- event create: verified current user/account generation; selected territory must be approved and the actor must be permitted (founder/manager/member; government territory restricted to main inspector);
- event edit/delete: creator or main inspector; event must be active and future for edit; date changes must preserve reminder atomicity;
- ratings: verified user; founders/managers cannot rate their own territory; inspector and community rating tables and 20-hour quota remain distinct;
- comments: verified user; one-comment quota per Telegram ID and territory across roles; update only by author and only while no replies exist;
- replies: founder/manager relationship to target territory and original comment author notification;
- inspector-rating request: founder/manager relationship and recipients derived from configured inspector records;
- recruitment: founder/manager only; contact must be a verified eligible manager of the same territory;
- approval and manager-vote callbacks: fixture actor, callback identity, territory state and session/request state must be checked at each transition.

For every mutation include authorized/unauthorized actor pairs, wrong-territory relationship, stale/deleted target, deletion lock, duplicate/replay and role-transition cases where applicable. Keep `author_mc_nickname` snapshots as authored historical context; do not resolve old authorship from the current profile.

The public webhook remains excluded from the QA router. Internal callback harness tests must not use a production Telegram secret or token.

## 6.6 Administrative user-list route is not an identity-free read

`GET /api/admin/users` requires the main-inspector actor but also repairs orphaned/unclaimed owners, synchronizes the directory and purges legacy removed accounts. Delayed owner binding can evaluate achievements and send a Telegram notification. Role fixtures must not use this route to enumerate or initialize actors during baseline capture.

Seed synthetic users, directory rows, ownership relations and city visual state directly through the approved disposable-D1 fixture bootstrap. Keep owner repair and legacy cleanup in explicit synthetic-only tests. This is a main-inspector route; it does not imply the existence of actual managers/inspectors in the current production dataset.

## 7.1 Profile-route fixture and background-work isolation

The handler audit in QA-3 §7.4.1 and §7.4.5 identifies `POST /api/me` as more than a profile SELECT: it may synchronize a changed Telegram username across history/ownership tables, start orphaned-territory repair, and start a skin refresh through external Minecraft providers. Both repair and skin-refresh promises are registered with `ctx.waitUntil` when an execution context is supplied; if it is absent, the handler awaits them inline. The skin task can update `users.xuid`, `skin_texture_id` and `skin_checked_at`; owner repair can change territory ownership/relationships, reconcile visual equipment, and in the delayed unclaimed-owner branch evaluate achievements.

For QA:
- seed the complete synthetic user/profile/role/territory fixture before the route is enabled;
- keep the signed synthetic Telegram username identical to the stored fixture username so the sync branch is not entered during baseline capture;
- do not use production-like Telegram IDs or real BOT_TOKEN values;
- replace skin resolution with a deterministic local fixture/no-network adapter;
- disable or intercept owner-repair/background tasks in the separate QA composition, and assert they cannot mutate unrelated fixture rows;
- provide a deterministic `waitUntil` collector and drain barrier; await every registered task before D1/outbox assertions and fixture teardown;
- test the no-`ctx.waitUntil` branch separately, because it awaits the same tasks inline;
- assert no Minecraft-provider request is made and no skin/profile columns or ownership/achievement rows change during baseline capture;
- test username-change and owner-repair behavior only as explicit isolated synthetic write scenarios, never as passive page-load setup.

This is a QA composition constraint, not a change to the production profile lifecycle.

## 7. Negative and tamper test matrix

At minimum, test the existing verifier and authorization boundaries against:

| Case | Expected result |
|---|---|
| Missing init data or missing hash | Reject / unauthorized |
| Wrong HMAC or altered signed field | Reject |
| Malformed user JSON | Reject |
| Missing user payload | Reject |
| Non-positive or invalid auth_date | Reject |
| auth_date more than 60 seconds in future | Reject |
| auth_date older than 24 hours | Reject |
| Missing local BOT_TOKEN | Reject |
| Signed ID has no local user row where verified profile is required | Deny verified-only action |
| Client submits `role`, `isInspector`, `isManager` or similar override | Ignore as authority; derive role from signed identity and local DB |
| User has no inspector row and does not match local main inspector setting | Must not receive inspector privileges |
| Manager/resident relation absent | Corresponding territory action denied |
| Non-manager attempts manager-only action | 403 / existing denial response |
| Account deletion lock present | Existing locked-account response; no bypass |

Exact status and message assertions should follow the actual endpoint contract, not a new QA-specific response format.

## 8. Isolation and data boundaries

QA-4 depends on all earlier gates:

- QA-1 frontend endpoint profile must fail closed and never silently use production;
- QA-2 Worker/D1 local bootstrap must use disposable local D1 and omit cron;
- QA-3 Telegram/media/notification adapters and default-deny egress must be in place.

Additional rules:

- local `INSPECTOR_CHAT_ID` is synthetic and cannot be copied to production;
- no production secrets, database IDs, user exports, Telegram IDs, or personal media;
- fixtures are versioned source data, deterministic and resettable;
- fixture seed/reset must be scoped to the disposable local database;
- no scheduled handler, Telegram webhook or real notification delivery;
- no test-auth branch selected by request parameter, header, fixture ID or UI control;
- production Worker must continue to reject unsigned or invalid init data and must never trust client role claims.

If a local Worker cannot be distinguished from production with positive evidence, do not start it.

## 9. Acceptance criteria

QA-4 is implementable only when:

1. fixture signer uses a local-only fake token and produces valid Telegram WebApp init data;
2. the existing verifier accepts valid fixtures and rejects tampered/expired/future fixtures;
3. request-level auth uses the same existing `getCurrentUser` path;
4. every application role and territory relation is derived server-side from synthetic local env/DB state;
5. verified-user and deletion-lock gates remain active;
6. role-negative tests prove protected endpoints deny unauthorized actors;
7. logs and artifacts contain no initData, HMAC, token, or real user data;
8. the network audit proves no production Worker, D1, map, Telegram or other external egress;
9. production build/config has no test-auth path or client role override.

Until all criteria pass, synthetic auth fixtures are **not implemented**, runtime captures remain blocked, and E3/E4/E5 remain pending.

## 10. Verified source snapshot

Branch: `docs/voxygen-visual-upgrade-blueprint`.

| Source | Blob SHA |
|---|---|
| `bot/src/auth/telegram.js` | `8909367789985caa55f4f332c5e18451b294abed` |
| `bot/src/auth/permissions.js` | `e2f9470af7d3b9e61cd3e1dec4f7ff61edb0606f` |
| `bot/src/features/territories/membership-service.js` | `aebf3960211b14e19a811f0494fda586631b9377` |
| `bot/src/worker.js` | `388f9b1ac80e492c5dd66982435daacce7eca3b1` |

Re-fetch source before implementation. This document records the inspected source contract; it does not claim that a signer, fixture pack, local Worker, or browser runtime exists.


Source baseline refresh (30 Dec 2026): `bot/src/features/territories/membership-service.js` and `bot/src/worker.js` were re-fetched at the reconciled branch head; their current hashes are recorded in the source table above. Telegram auth verification and permission module hashes are unchanged.