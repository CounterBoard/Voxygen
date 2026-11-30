# GeyserMC successful-response diagnostics

**Date:** 2026-11-30

## Context

The Java skin fallback diagnostics showed all three Java name-lookup endpoints returning HTTP 403, while no GeyserMC failure event was present. Inspection found that GeyserMC responses with HTTP 2xx were parsed without recording whether the expected `xuid` or `texture_id` fields were actually present.

## Changes

- Record a structured `geyser_skin_lookup_response` event for successful GeyserMC responses, including stage, host, HTTP status and boolean field-presence indicators only.
- Emit `geyser_xuid_lookup_missing_xuid` when a successful username lookup contains no usable XUID.
- Emit `geyser_skin_lookup_missing_texture` when a successful skin lookup contains no valid texture ID.
- Keep response values, player nicknames, XUIDs and UUIDs out of diagnostic logs.
- Add a regression test for a successful but incomplete XUID response followed by Java fallback.
- Update profile-loading and architecture documentation.

## Behavior preserved

The GeyserMC-first lookup order, Java fallback, cache behavior, D1 persistence and API response shape are unchanged. The change adds observability only.
