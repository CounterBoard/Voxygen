# Keep profile settings header inset while sticky

**Date:** 2026-12-15

- Remove the negative top-margin and compensating top-padding combination from the sticky settings header.
- Set the sticky offset to the modal content inset so the Save action stays 15 px from the top edge, matching its horizontal inset.
- Preserve the horizontal bleed, bottom spacing, and lower-quarter background fade.
- Update the settings UI regression assertion and feature documentation.
