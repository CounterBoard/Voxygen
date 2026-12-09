# Government banner pattern, profile labels and review spacing

**Date:** 2026-12-10  
**Branch:** `main`

## Changes

- Government-territory banner color selection now chooses a different pattern template on every click, including when the already-selected color is clicked again. The current template is excluded from the shared random selection helper; founder/mayor behavior remains unchanged.
- The unverified-profile status label now reads **«Ник не указан»** without changing its muted color. The nickname input placeholder now reads **«Никнейм на MP»**.
- Review edit mode uses the 12 px `--theme-space-3` token for the gap between the author's nickname and the edit field, and for the space below the field. The review card's existing 12 px inner padding remains the reference.
- Item 4 from the previous batch was intentionally left unchanged.

## Verification

- Added regression coverage for selecting a different banner pattern while excluding the current one, the profile labels, and review edit spacing.
- CI verifies unit tests, frontend build, Worker syntax and Worker bundling dry run.
- Manual rendering and production deployment remain separate checks.
