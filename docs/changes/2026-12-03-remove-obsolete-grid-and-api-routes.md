# Remove obsolete grid and unused API routes

**Date:** 2026-12-03

## Removed functionality

- Removed the obsolete Vox Grid feature completely: HTTP routes, Worker composition, service, service tests and feature documentation.
- Added world schema migration `2026-12-v42` with `DROP TABLE IF EXISTS vox_grid`, removing the legacy table and its stored grid data from existing installations.
- Removed the unused explicit `POST /api/territories/claim-owner` endpoint and its claim-only service logic. Automatic stale/unclaimed owner repair remains active during profile synchronization, as do account-deletion and identity-transfer ownership handoffs.
- The image endpoint removal was incorrect: `GET /api/territories` still emits `marker_url` values pointing to it. The route and image service have been restored; this endpoint is required for map marker rendering.
- Removed duplicate REST-style `PATCH /api/admin/users/:id`, `DELETE /api/admin/users/:id`, `PATCH /api/comments` and `DELETE /api/comments` aliases. The frontend's canonical POST endpoints remain unchanged.
- Removed the unused `isValidJavaNickname` Worker import.

## Preserved contracts

- Managed-user updates/deletions remain available through `POST /api/admin/users/update/:id` and `POST /api/admin/users/delete/:id`.
- Review edits/deletions remain available through `POST /api/comments/update` and `POST /api/comments/delete`.
- Territory ownership recovery still runs automatically for uniquely matched verified users. The separate account-cleanup and Telegram-ID-transfer ownership paths are unchanged.
- Catalogue images remain embedded as `image_data` data URIs; equipped map-marker images use the restored image-serving endpoint.
- No other map publication or Deep Zoom integration was changed.

## Verification coverage

- Router regression tests assert that removed routes return 404 and the canonical POST contracts still dispatch.
- Route authorization matrix no longer treats removed endpoints as active protected routes.
- Database initialization tests assert the v42 migration drops the obsolete table.
- Obsolete feature/service-specific tests are removed with their implementation.
