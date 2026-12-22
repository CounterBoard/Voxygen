# Settings sticky header overlap correction

**Date:** 2026-12-23  
**Scope:** visual-only correction to the profile settings modal.

- Preserve the header's original 15 px sticky offset (`top: var(--theme-modal-content-padding)`) so its position relative to the rounded modal edge and the existing content layout do not change.
- Add a separate sticky surface mask at the top of the scroll container. Its height matches the modal content padding and its negative bottom margin keeps the header and following content in their original positions. While scrolling, the mask covers the exposed strip above the header so section headings such as «Основные» cannot show through.
- Keep the existing gradient, horizontal title and Save insets, 44 × 44 px Save action, section spacing and mini-section label insets unchanged.
- Update the UI regression contract to require the original header offset and the covering mask.

No settings state, persistence, API, permission, modal sizing or section layout behavior changed.
