# Fix territory creation service initialization

- Moved territory creation service composition below achievement service initialization.
- Prevented the temporal-dead-zone ReferenceError for `evaluateAchievementsForTerritory` during Worker module loading.
- Preserved the territory creation handler, injected dependencies, API responses, and runtime behavior.
