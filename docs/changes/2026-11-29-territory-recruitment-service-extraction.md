# Territory recruitment service extraction

**Date:** 2026-11-29  
**Area:** Territory management / recruitment

- Extract authenticated recruitment-advert save and contact-manager update handlers into `bot/src/features/territories/recruitment-service.js`.
- Move the shared lost-contact cleanup helper with them; keep Worker route dispatch and the recruitment GET path unchanged.
- Preserve manager authorization, selected-contact validation and fallback, Telegram username requirements, D1 writes, cleanup timing and best-effort behavior.
- Add service-level regression tests and update the architecture and territory-management documentation.
