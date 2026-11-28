# Territory recruitment service extraction

**Date:** 2026-11-29  
**Area:** Territory management / recruitment

- Extract authenticated recruitment-advert save and contact-manager update handlers into `bot/src/features/territories/recruitment-service.js`.
- Move the shared lost-contact cleanup helper with them; keep Worker route dispatch and the recruitment GET path unchanged.
- Preserve manager authorization, selected-contact validation and fallback, Telegram username requirements, D1 writes, cleanup timing and best-effort behavior.
- Add service-level regression tests and update the architecture and territory-management documentation.

- Fix city manager contact selection: allow choosing the recruitment contact before the first advert save, persist it with the advert, and show inline button errors/loading state.
- Expose the existence of a saved recruitment advert in the city-management response; document the expected resident-to-manager list transition.
