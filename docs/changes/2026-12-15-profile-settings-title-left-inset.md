# Match the profile settings title's left inset to its top inset

**Date:** 2026-12-15

- Set the «Настройки» title's left inset to `--theme-space-3` (12 px), the nearest approved spacing value to its 12.5 px top line-box inset.
- Account for the 1 px modal border: the visible left distance from the outer panel edge to the title line box is 13 px.
- Preserve the 15 px right inset for Save and all existing sticky-header geometry.
- Update the UI regression assertion and interface/settings documentation.
