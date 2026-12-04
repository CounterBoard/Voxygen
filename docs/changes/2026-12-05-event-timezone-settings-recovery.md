# Event timezone settings recovery documentation

**Date:** 2026-12-05

Clarified the dependency between event creation/editing and the shared user-settings request.

- Documented that the initial `GET /api/user-settings` failure leaves timezone readiness false, shows the retry banner and disables event create/edit actions.
- Clarified that event listing/reminders remain available and main-inspector deletion remains available while edit is disabled.
- Documented the bounded console diagnostic fields and correlation through `X-Request-ID`.
- Distinguished initial-load failure from a later background refresh failure, where last-known settings remain active.
