# Clarify immediate demotion in two-manager territories

**Date:** 2026-12-11

## Correction

The prior commit temporarily changed ordinary two-manager demotion to reject the operation when no independent voter existed. That did not match the intended behavior. This correction restores the established rule:

- When exactly two founders/mayors remain, the initiating manager's confirmed demotion of the other is applied immediately through `applyManagerChange`; no vote is created.
- When additional eligible managers exist, the existing 24-hour voting flow and threshold remain unchanged.
- Main-inspector direct roster operations remain unchanged.

## Regression coverage

- Restored tests for the immediate two-manager path and the larger-group vote path.
- Restored the UI's distinct success notice for immediate demotion versus a pending vote.
- Updated the territory-management feature documentation to match the intended behavior.
