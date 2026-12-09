# Government banner pattern, profile labels and review spacing

**Date:** 2026-12-10  
**Branch:** `main`

## Changes

- Government-territory banner color selection now chooses a different pattern template on every click, including when the already-selected color is clicked again. The current template is excluded from the shared random selection helper; founder/mayor behavior remains unchanged.
- The large profile fallback title now reads **«Minecraft никнейм»**. The smaller muted status label remains **«Ник не указан»**, and the nickname input hint remains **«Ваш ник в Minecraft»**.
- The extra bottom margins below the review text and edit-field row are removed. The card's existing 12 px (`--theme-space-3`) bottom padding now matches its left/right inset. The author's nickname-to-edit-field gap remains 12 px.
- Item 4 from the previous batch was intentionally left unchanged.

## Verification

- Added regression coverage for selecting a different banner pattern while excluding the current one, the profile labels, and review edit spacing.
- CI verifies unit tests, frontend build, Worker syntax and Worker bundling dry run.
- Manual rendering and production deployment remain separate checks.
