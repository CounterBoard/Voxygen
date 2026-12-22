# Settings scroll-area separation

**Date:** 2026-12-23  
**Scope:** visual-only correction to the profile settings modal.

- Keep the «Настройки» header outside the scrollable content region. It remains in its original position, with the original 15 px top inset, gradient, horizontal title and Save insets, 44 × 44 px Save action, and section spacing.
- Make the modal shell a bounded flex column with hidden outer overflow. The settings body below the header is the only scroll container (`overflow-y: auto`, `min-height: 0`), so section headings and controls cannot scroll into or above the header area.
- Remove the intermediate sticky mask; clipping is provided by the actual scroll viewport rather than an overlay.
- Update the UI regression contract to assert the separate fixed header and inner scroll region.

No settings state, persistence, API, permission, modal width, rounded corners or content styling changed.
