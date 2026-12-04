# Functional System audit snapshot refresh

Date: 2026-12-04

Refreshed the audit/history sections in `Functional_System.txt` against current source and GitHub Actions:

- Added an explicit note that section 34 contains dated audit snapshots; current module ownership is defined by `docs/ARCHITECTURE.md` and feature specs.
- Updated the latest main CI and map-assets validation run references, while keeping the last recorded map-assets production publication separate from validation.
- Aligned the protected route-auth matrix count with the current test file (72 method/path combinations).
- Clarified that `GET /api/ratings` was removed; the current approved-territory filters live in the territory read, feedback and screenshot services.
- Updated source paths after frontend and backend service extraction, including map upload/loader, D1 diagnostics and territory award sticker delivery.
- Replaced a stale test path with the current `tests/orphaned-owner-repair.test.js` coverage.

This was a documentation/source review. No production Worker deployment, D1 mutation, map upload or live Cloudflare runtime test was performed.
