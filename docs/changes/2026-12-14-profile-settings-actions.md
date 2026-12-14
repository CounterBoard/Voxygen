# Profile settings modal actions

**Date:** 2026-12-14

- Replaced the profile settings close (X) control with a filled purple Save icon button. Activating it flushes pending autosaves and closes the modal through the existing close path.
- Made the settings header sticky within the scrollable modal so the Save control remains in the upper-right corner while scrolling.
- Restyled the `По умолчанию` action with the outlined purple border, soft purple background and purple text used by the event image file-picker.
- Added UI contract assertions and updated the user-settings feature documentation. No API, persistence or autosave semantics changed.
