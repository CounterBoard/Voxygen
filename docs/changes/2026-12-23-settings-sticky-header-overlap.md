# Settings sticky header overlap correction

**Date:** 2026-12-23  
**Scope:** visual-only correction to the profile settings modal.

- Align the sticky «Настройки» header with the top edge of its scroll container (`top: 0`). The previous 15 px sticky offset exposed a strip above the header while content scrolled beneath it, allowing the «Основные» heading to remain visible above the header.
- Keep the existing horizontal title and Save insets, 44 × 44 px Save action, surface gradient, section spacing and mini-section label insets unchanged.
- Extend the UI regression contract to require a zero sticky top offset and reject the previous content-padding offset.

No settings state, persistence, API, permission, modal sizing or section layout behavior changed.
