# Architecture map: HTTP router ownership

Date: 2026-12-04

Updated the architecture feature table to match the current composition model:

- `bot/src/http/router.js` owns ordered HTTP method/path dispatch.
- `bot/src/worker.js` composes feature services, injects dependencies, and owns outer request lifecycle plus webhook/scheduled coordination.
- Feature services own domain behavior and do not create their own route tables.

Corrected the ownership notes for territory award placement, user profile/registration, manager voting, resident membership, map publication and user management. No code or runtime behavior changed.
