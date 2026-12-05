# Document active role resolution helper

**Date:** 2026-12-05

After removing the unused `isInspector` helper, added the active `getRoleByTelegramId` resolver to the security model.

The row documents the actual precedence: configured main-inspector ID/username, then the D1 `inspectors` table, then ordinary `user`.
