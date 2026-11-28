# Territory recruitment backend

**Status:** current implementation  
**Updated:** 2026-11-29  
**Backend source:** `bot/src/features/territories/recruitment-service.js`  
**UI source:** `src/features/territory-management/CityManagementProfile.jsx`

## Responsibilities

The recruitment service owns authenticated writes to a territory's recruitment advert and its selected contact manager. It also owns the cleanup helper used when a manager/contact relationship is removed or changed. Worker retains HTTP route dispatch and the existing recruitment GET behavior.

## API contracts

- `POST /api/recruitment`: save description, enabled state and selected manager contact. The selected contact is normalized and must match a current manager; if it does not, the existing fallback to the first manager with a Telegram username is preserved.
- `POST /api/recruitment/contact`: change the contact to another current manager. Both the requesting user and selected user must be managers; the selected user must have a Telegram username and the advert must already exist.
- `GET /api/recruitment`: remains in Worker and is unchanged.

## Contact cleanup

`hideRecruitmentIfContactLost` disables an advert and clears its contact only when the advert is currently enabled and the stored contact matches the target user's current or supplied previous Telegram username. The helper remains best-effort at its existing owner/manager/account cleanup call sites; their ordering and error handling are unchanged.

## Invariants

- Existing routes, request and response shapes, HTTP statuses, authorization, table initialization and D1 schema remain unchanged.
- Saving an advert still initializes the recruitment table after authentication and before parsing JSON.
- The selected contact fallback and normalization semantics remain unchanged.
- No new Telegram notifications or changes to owner/manager transition behavior are introduced.

## Regression coverage

`tests/territory-recruitment-service.test.js` covers authentication ordering, validation, selected-contact selection/fallback, manager authorization, contact update requirements and conditional lost-contact cleanup. Existing territory-management UI and route-auth tests continue to protect the frontend and public route contracts.


## Choosing a contact before the first advert save

- The city-management response includes `recruitmentExists` alongside the current `recruitmentUsername`, so the UI can distinguish an uncreated advert from an advert with no selected contact.
- Managers may preselect a contact before creating the advert. The selection is held locally and passed into the first `POST /api/recruitment` save; the saved advert then persists the selected manager.
- When an advert already exists, changing the contact continues to use `POST /api/recruitment/contact`.
- Contact buttons show a saving state, prevent duplicate taps, and display validation or server errors next to the manager list.
- A promoted manager is intentionally removed from `city_memberships` and added to `territory_managers`; therefore they appear in the founders/mayors list rather than the residents list.
