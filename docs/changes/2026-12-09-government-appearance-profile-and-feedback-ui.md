# Government territory appearance and feedback UI corrections

**Date:** 2026-12-09  
**Branch:** `main`

## Changes

- Added a main-inspector profile panel for each approved government territory. It exposes only **Оформление территории**, with **Баннер** and **Награды**; there is no marker editor.
- Government banner reads/updates are restricted to the main inspector. Marker writes remain explicitly rejected for government territories. Award placement on government territories is main-inspector-only; ordinary territory permissions are unchanged.
- Changing a government banner color preserves the currently selected gradient template.
- Stacked the unverified-profile nickname field and confirmation action at full available width.
- Made review/reply edit fields flexible across the available row width and confirmation controls square (44 × 44 px).
- Review author labels now use the stored Minecraft nickname and never fall back to a Telegram username.

## Verification

- Added UI contract tests for the government appearance panel, profile form width, review edit geometry and nickname-only author labels.
- Extended service tests for government appearance reads/writes and main-inspector award placement.
- GitHub Actions on the resulting `main` commit is the automated verification gate. Production behavior still requires a separate application-level check.
