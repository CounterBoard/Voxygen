# Settings scroll-area separation

**Date:** 2026-12-23  
**Scope:** visual-only correction to the profile settings modal.

- Keep the «Настройки» header outside the scrollable content region.
- Restore the 15 px top inset on the modal shell using `var(--theme-modal-content-padding)`. The previous scroll-area refactor set the shell's top padding to zero, so the claimed inset was not present.
- The settings body below the header is the only scroll container (`overflow-y: auto`, `min-height: 0`), so section headings and controls cannot scroll into or above the header area.
- Preserve the existing header gradient, horizontal title and Save insets, 44 × 44 px Save action, section spacing, rounded corners and content styling.
- Update the UI regression contract to require the top inset as well as the isolated scroll region.

No settings state, persistence, API, permission, modal width or content behavior changed.
