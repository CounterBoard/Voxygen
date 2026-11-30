# Territory settings service extraction

**Date:** 2026-11-30  
**Scope:** Backend Worker decomposition — territory metadata and coordinate writes

## Changes

- Extracted `renameTerritory`, `saveCityAdditionalInfo` and `updateTerritoryCoords` into `bot/src/features/territories/settings-service.js`.
- Kept the existing HTTP route declarations and request/response contracts in `bot/src/worker.js`.
- Injected authorization, world-schema initialization, territory-manager checks, coordinate validation and JSON response helpers.
- Added focused service tests for successful updates, manager/main-inspector authorization, coordinate updates and government-territory restrictions.

## Preserved behavior

- No API paths, request payloads, response shapes, authorization rules, SQL schema or notification behavior changed.
- Territory renaming and additional information remain restricted to territory managers.
- Coordinate updates remain restricted to main inspectors and retain the existing coordinate validation.
- Government territories continue to reject additional-information updates.
- Owner transfer, territory deletion, financial logic and database initialization internals remain untouched.
