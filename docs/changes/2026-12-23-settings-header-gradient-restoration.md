# Settings header gradient anchored beneath Save

**Date:** 2026-12-25  
**Scope:** visual-only correction to the fixed settings header.

- The 3 px fade is anchored to the header row itself, not inserted as the first child of the scroll container.
- The header row is a positioning context. A separate absolutely positioned overlay spans its full width with `left: 0`, `right: 0`, `bottom: -3px`, and `height: 3px`. This places the fade immediately below the bottom edge of the 44 × 44 px Save button/header row and lets it overlap the first 3 px of the scrolling viewport.
- The overlay fades from the modal surface color to transparent over exactly 3 px and has `pointer-events: none`, so it cannot block controls.
- Removed the previous sticky element from inside the scroll content. That placement did not explicitly tie the gradient to the Save/header boundary and could leave the transition visually indistinguishable from the modal background.
- The header remains outside the independently scrollable settings content. Preserve the 15 px modal top inset, horizontal title and Save insets, button dimensions, rounded shell, and zero extra gap after the header.
- Regression tests assert that the overlay is positioned relative to the header, occurs after the Save control, is exactly 3 px tall, and is not implemented as a sticky child of the scroll viewport.

No settings state, persistence, API, permission, modal dimensions or content styling changed.
