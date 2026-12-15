# Profile settings title left inset

- Set the «Настройки» title's visible inset to exactly 32 px from the modal's outer left border.
- The CSS uses `calc(var(--theme-space-8) - 1px)` to compensate for the modal's 1 px border while retaining the approved 32 px spacing token as the effective distance.
- Preserved the sticky top offset, vertical centering against the 44 × 44 px Save action, Save right inset, gradient, and section spacing.
- Added a UI regression assertion for the border-compensated inset.
