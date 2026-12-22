# Settings header and mini-section visual correction

**Date:** 2026-12-22  
**Scope:** visual-only correction to the profile settings modal.

- Restore the established full-width sticky header treatment: 15 px sticky top inset, 32 px visible title left inset, 15 px Save right inset, 44 × 44 px Save action, and a lower fade gradient that stays opaque through the Save row.
- Remove the unrequested 60 px solid navigation strip, bottom border and navigation shadow. The header itself has no added rounded corners.
- Keep «Основные» explicitly on the primary text color so it remains readable beneath the sticky header.
- Indent the four mini-section labels — «Тема интерфейса», «Часовой пояс», «Масштаб карты» and «Уведомления территорий» — by 12 px on the left using the shared spacing token. Do not add vertical spacing above those labels.
- Update the UI regression contract to assert the gradient geometry, the horizontal label inset and the absence of the incorrect vertical margins and added strip decoration.

No settings state, persistence, API or permission behavior changed.
