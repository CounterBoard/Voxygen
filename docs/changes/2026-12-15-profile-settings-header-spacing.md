# Balance the sticky profile settings header spacing

**Date:** 2026-12-15

- Extend the sticky settings header background to the full inner width of the modal card.
- Apply the shared `--theme-modal-content-padding` token equally to the header's top, bottom, left and right insets.
- Replace the one-off header gap and bottom spacing with `--theme-space-3` and `--theme-modal-content-padding`.
- Strengthen the settings UI contract test and document the spacing behavior. No interaction or persistence behavior changed.
