# Functional system documentation alignment

Date: 2026-12-04

Updated `Functional_System.txt` against the current `main` implementation and the merged architecture/removal work:

- Removed the abandoned VOX Grid API, table and attribution references.
- Removed the obsolete URL-grid map format; documented Deep Zoom as the only supported manifest/client source.
- Corrected the current API inventory: removed GET ratings/recruitment and obsolete REST-style aliases, plus the removed territory-owner claim route.
- Updated the route source to `bot/src/http/router.js`.
- Updated the current D1 schema version to `2026-12-v42` and retained the v28 note as historical migration context.
- Clarified that aggregate ratings and the viewer's own rating are delivered through `GET /api/territories`, while `POST /api/ratings` remains the submission route.

No application code, database data, deployment configuration or production resources were changed.
