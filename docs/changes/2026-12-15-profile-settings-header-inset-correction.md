# Correct the profile settings header top inset

**Date:** 2026-12-15

- Remove top padding from the scrollable modal shell while retaining the 15 px horizontal and bottom content insets.
- Make the sticky header the single owner of the 15 px top inset, so the shell padding and sticky offset cannot accumulate into a doubled top gap.
- Preserve the 15 px horizontal header content inset, 8 px separation before «Основные», lower-quarter fade, and 44 × 44 px Save action.
- Extend the settings UI regression test and modal-shell geometry contract to cover the split top/side/bottom padding, and update the settings and interface-rule documentation.
