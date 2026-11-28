# Global settings expiry refresh

**Date:** 2026-11-28  
**Area:** Global settings / user settings

- Refresh the main-inspector global settings panel just after the earliest active override expires, so its status no longer remains stuck on the previous “До …” timestamp.
- If the panel is backgrounded when the expiry timer fires, refresh when the app becomes visible again.
- Add regression coverage that expired global map-zoom overrides are ignored by the user-settings API and the personal map zoom becomes effective again.
- Preserve the existing API payloads, D1 rows, expiry timestamps and user-settings polling/expiry behavior.
