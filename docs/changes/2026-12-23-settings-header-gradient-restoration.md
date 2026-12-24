# Settings header bottom gradient alignment

**Date:** 2026-12-25  
**Scope:** visual-only correction to the fixed settings header and scroll viewport.

- Keep the settings header outside the scrollable content viewport.
- End the header row directly at the bottom of the Save button; do not add a section-sized bottom margin or extra header padding.
- Put the 3 px fade at the top edge of the scroll viewport as a separate sticky overlay. Its opaque start uses the modal surface color and fades to transparent across exactly 3 px, over the actual scrolling content rather than into the modal's identical background.
- The overlay uses `position: sticky`, `top: 0`, `height: 3px`, `margin-bottom: -3px`, and `pointer-events: none`; it remains at the viewport edge while content scrolls beneath it.
- Preserve the modal's 15 px top inset, horizontal title and Save insets, button dimensions, rounded shell, and independent scroll behavior.
- Update the UI regression contract to require the separate 3 px overlay and zero extra gap after the header.

No settings state, persistence, API, permission, modal dimensions or content styling changed.
