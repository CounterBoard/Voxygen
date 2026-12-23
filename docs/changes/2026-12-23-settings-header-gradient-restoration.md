# Settings header bottom gradient restoration

**Date:** 2026-12-23  
**Scope:** visual-only correction to the fixed settings header.

- Extend the header's gradient through the existing visual gap below it so the lower fade remains visible with the content in a separate scroll viewport.
- Move the previous `marginBottom: calc(section-gap + 4px)` into equivalent bottom padding (`calc(section-gap + 9px)`), retaining the existing 5 px internal padding plus 4 px spacing without changing where the scrollable content begins.
- Keep the header fixed outside the scroll region, preserve the 15 px modal top inset, horizontal title and Save insets, button dimensions, and the scroll container.
- Update the UI regression contract for the extended gradient and equivalent spacing.

No settings state, persistence, API, permission, modal dimensions or content styling changed.
