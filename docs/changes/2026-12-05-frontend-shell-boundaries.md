# Frontend shell boundary audit

**Date:** 2026-12-05

Compared the current frontend entry point and root composition with the architecture map and developer guide.

- Added a dedicated application-shell specification for bootstrap, root-owned state, shared hooks, screen composition, refresh policy and feature boundaries.
- Documented that `src/App.jsx` is still a mixed composition/legacy-screen module rather than a pure shell; new feature behavior should live under `src/features/`.
- Clarified that `bot/schema.sql` is only the base D1 bootstrap schema; runtime schema inventory and upgrades live in DB initializers and migrations.
- Linked the specification from the central index, architecture map and developer guide.
