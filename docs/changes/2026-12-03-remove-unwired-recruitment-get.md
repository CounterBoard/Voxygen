# Remove the unwired recruitment GET route

**Date:** 2026-12-03

## Change

- Removed the nonfunctional `GET /api/recruitment` route from the API router. Its handler was never implemented or injected by Worker.
- Kept `POST /api/recruitment` and `POST /api/recruitment/contact` unchanged.
- Recruitment read data remains available through `GET /api/territories`, which is the endpoint used by the current territory-management UI.
- Updated the recruitment feature contract and added router regression coverage for the 404 response and both supported POST routes.

## Compatibility

No active frontend caller used the standalone GET route. The change removes an advertised-but-broken API path without changing database schema, persisted data, authorization, or supported recruitment workflows.
