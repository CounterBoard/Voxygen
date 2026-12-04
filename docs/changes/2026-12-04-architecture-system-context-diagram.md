# Architecture system-context diagram

Date: 2026-12-04

Added a Mermaid system-context diagram to `docs/ARCHITECTURE.md` showing:
- Telegram Mini App → frontend Worker → backend Worker;
- backend D1, Telegram Bot API and GitHub integration;
- map source upload to the storage Release, workflow dispatch, asset generation and public map-assets delivery.

Also clarified that the territory feedback service owns public approved-territory comment reads and that the map read service is the legacy `/api/map` fallback, not the primary Deep Zoom delivery path.
