# User Minecraft skin service extraction

**Date:** 2026-11-30

## Changes

- Moved Minecraft skin texture validation, GeyserMC/Xbox lookup, Java/Mojang fallback, D1 skin cache refresh and safe avatar URL construction from `bot/src/worker.js` into `bot/src/features/users/skin-service.js`.
- Worker and existing account/profile handlers continue to call the same helpers; route dispatch, authorization and account workflows remain in Worker.
- Added focused tests for input validation, fresh cache reuse and GeyserMC texture resolution/persistence.
- Updated the architecture map and profile-loading documentation.

## Preserved behavior

- Existing GeyserMC-first and Mojang fallback order, six-hour resolved-skin refresh interval, caller-specific refresh behavior, cache preservation on upstream failures and `mc-heads.net` URL format remain unchanged.
- No API, D1 schema, authorization, account identity transfer, territory ownership or financial behavior changed.
