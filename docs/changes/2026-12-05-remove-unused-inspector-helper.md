# Remove unused inspector permission helper

**Date:** 2026-12-05

Removed `isInspector` from the permissions factory and Worker composition because the only remaining reference was its unused destructuring; no feature handler or service consumed it. The security model now lists only permission helpers that are part of the composed runtime contract.

`getRoleByTelegramId` remains available to the services that need to resolve the current role. This change does not alter authorization behavior or route access.
