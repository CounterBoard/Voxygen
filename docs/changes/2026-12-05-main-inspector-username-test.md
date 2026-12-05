# Main-inspector username authorization regression coverage

**Date:** 2026-12-05

Extended the permissions service test to cover the configured main-inspector username path in `requireMainInspector`, including `@` prefix and case-insensitive matching, and rejection of a different username.

The test-only change does not alter authorization behavior.
