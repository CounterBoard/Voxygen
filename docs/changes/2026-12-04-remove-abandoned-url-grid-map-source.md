# Remove abandoned URL-grid map source

**Date:** 2026-12-04

The map publication pipeline has always generated Deep Zoom manifests. The 12×12 URL-grid format was only a reserved future placeholder: the generator emitted an empty URL array and no publication workflow produced that source type.

Removed the dormant URL-grid branch from the map viewport, manifest loader and upload-completion polling. The frontend now accepts only the verified Deep Zoom source format. The legacy `GET/HEAD /api/map` fallback remains unchanged because the current loader still uses it when the manifest endpoint returns HTTP 404.

The map-assets repository's generator, manifest contract and README are updated separately. No API route, D1 schema, map coordinates, Deep Zoom tile selection or publication workflow behavior is changed.

Validation: focused world-map loader, viewport and upload contract tests, full `npm test`, frontend build and Worker bundle checks run in CI. A manual map display/upload smoke test is still required after merge.
