# Feature specification route-ownership alignment

Date: 2026-12-04

Updated feature specifications after the HTTP router extraction:

- Clarified that `bot/src/http/router.js` owns HTTP method/path dispatch, while `bot/src/worker.js` composes services and supplies dependencies.
- Updated the account cleanup, identity transfer, user management/registration, global settings, territory administration, screenshot, treasury and map publication specs.
- Corrected profile-loading ownership to distinguish `profile-service.js`, `registration-service.js`, `skin-service.js`, router dispatch and Worker composition.
- Updated screenshot visibility to require both an approved screenshot and an approved parent territory.

No route, payload, authorization, D1 schema or runtime behavior was changed. This is documentation alignment against the current source tree.
