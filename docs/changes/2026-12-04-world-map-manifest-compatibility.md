# World map manifest compatibility

Date: 2026-12-04

Clarified the frontend map specification against the shared coordinate validator and the map-assets generator:

- Legacy manifests without `source.coordinateSystem` remain accepted and use the fixed Voxygen world bounds.
- The current generator emits `minecraft-world-block-centers` with the exact X/Z bounds.
- The frontend also accepts the legacy `minecraft-block-pixel-centers` alias only when all four bounds match.
- Unknown coordinate types and mismatched bounds are rejected; a present invalid manifest never triggers the legacy image fallback.

No application or map pipeline behavior changed.
