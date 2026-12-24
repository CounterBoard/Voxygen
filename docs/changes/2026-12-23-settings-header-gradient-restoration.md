# Settings header bottom gradient alignment

**Date:** 2026-12-25  
**Scope:** visual-only correction to the settings header.

- Keep the settings header outside the scrollable content viewport.
- End the header's visual strip immediately below the 44 px Save button, with exactly 3 px reserved for the bottom fade.
- Keep the surface opaque through the button area, fading to transparent only across the final 3 px: `linear-gradient(to bottom, surface 0%, surface calc(100% - 3px), transparent 100%)`.
- Keep the section gap below the header separate from the gradient using `marginBottom: calc(var(--theme-layout-section-gap) + 4px)`; do not stretch the gradient through that gap.
- Preserve the modal's 15 px top inset, horizontal title and Save insets, button dimensions, and independently scrollable settings content.
- Update the UI regression contract to require the 3 px fade and reject the previous stretched-gradient styles.

No settings state, persistence, API, permission, modal dimensions or content styling changed.
