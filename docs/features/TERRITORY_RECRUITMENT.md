# Territory recruitment backend

**Status:** current implementation  
**Updated:** 2026-12-31  
**Backend source:** `bot/src/features/territories/recruitment-service.js`  
**UI source:** `src/features/territory-management/CityManagementProfile.jsx`

## Responsibilities

The recruitment service owns authenticated writes to a territory's recruitment advert and its selected contact manager. It also owns the cleanup helper used when a manager/contact relationship is removed or changed. `bot/src/http/router.js` owns HTTP route dispatch. The POST write/contact handlers are injected from `recruitment-service.js`. Recruitment data is read as part of the territory payload returned by `GET /api/territories`; there is no separate recruitment GET endpoint.

## API contracts

- `POST /api/recruitment`: save description, enabled state and selected manager contact. The requested contact is retained only when it is a current owner/manager with a verified account, a non-empty Minecraft nickname, a Telegram username and no account-deletion lock. If the requested contact is ineligible, the service falls back to the first eligible contact in the existing owner/manager order. If no eligible contact exists, the advert can still be saved without a contact, preserving the existing optional-contact behavior.
- `POST /api/recruitment/contact`: change the contact to another current manager. Both the requesting user and selected user must be managers; the selected user must have a Telegram username and the advert must already exist.
- Both write paths recheck the requesting user's account-deletion lock, approved-territory status and current owner/manager relationship in the D1 write statement. The requesting user's verified Minecraft profile is not an authorization requirement. Saving an advert resolves an eligible contact before the write and rechecks that contact's status, Minecraft nickname, Telegram username, deletion-lock state and current owner/manager relationship atomically; changing the contact performs the same contact revalidation.

## Contact cleanup

`hideRecruitmentIfContactLost` disables an advert and clears its contact only when the advert is still enabled and the stored contact still matches the target user's current or supplied previous Telegram username at the UPDATE boundary. This conditional write prevents a delayed cleanup from clearing a replacement contact saved concurrently. The helper remains best-effort at its existing owner/manager/account cleanup call sites; their ordering and error handling are unchanged.

## Invariants

- The supported recruitment API consists of the two POST routes below; recruitment reads continue through `GET /api/territories`. The previously declared standalone `GET /api/recruitment` was nonfunctional and has been removed (PR #147). Existing POST request and response shapes, HTTP statuses and D1 schema remain unchanged; authorization and the selected contact are now revalidated at the write boundary to close stale-role races.
- Saving an advert still initializes the recruitment table after authentication and before parsing JSON.
- Contact lookup and the atomic write use the same eligibility rules. An ineligible first manager must not make an otherwise authorized recruitment save fail with a misleading permissions error.
- Telegram usernames are compared using the same canonical form on both sides (case-insensitive, with optional leading `@` and surrounding whitespace ignored); persisted and returned contact usernames retain the normalized display form.
- No new Telegram notifications or changes to owner/manager transition behavior are introduced.

## Regression coverage

`tests/territory-recruitment-service.test.js` covers authentication ordering, validation, selected-contact selection/fallback, manager authorization, contact update requirements and conditional lost-contact cleanup. `tests/api-router.test.js` verifies that the unsupported standalone GET returns the standard 404 response while both POST routes remain dispatched. Existing territory-management UI and route-auth tests continue to protect the frontend and public route contracts.
