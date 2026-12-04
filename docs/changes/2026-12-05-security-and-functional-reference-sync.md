# Security and functional reference synchronization

**Date:** 2026-12-05

Aligned the security and long-form functional references with the extracted Telegram webhook module and current frontend modularization boundary.

- Updated the source ownership for `POST /api/webhook`: the dispatcher is now `bot/src/telegram/webhook.js`, composed by Worker and routed through `bot/src/http/router.js`.
- Added the new webhook dispatch-order regression test to the security verification inventory and functional history.
- Clarified that `src/App.jsx` still contains legacy screens and shared UI primitives alongside the application composition root.
