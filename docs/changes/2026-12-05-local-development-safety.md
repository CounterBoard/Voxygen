# Local development and deployment safety

**Date:** 2026-12-05

Audited the Vite entry/configuration and public API base URLs against the quick-start instructions.

- Clarified that `npm run dev` serves only the frontend and currently still targets production backend/D1 and map-assets endpoints through fixed constants in `src/config/api.js`.
- Documented that there is no Vite API proxy or environment override and no one-command isolated local stack.
- Added a warning against running write/admin/destructive workflows from the local frontend when production data is not intended.
- Clarified that every commit to `main` triggers the owner-confirmed Cloudflare Git integration deployment and that GitHub validation is a separate process.
