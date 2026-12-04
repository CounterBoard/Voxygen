# Functional System router and award permission alignment

Date: 2026-12-04

Aligned current notes in `Functional_System.txt` with the extracted HTTP router and award placement permission checks:

- The API router owns HTTP method/path dispatch; Worker composes handlers and retains webhook/scheduled orchestration.
- Clarified the boundary for manager voting, resident membership and award placement services.
- Corrected the current award-placement permission description: the approved territory owner/founder or an assigned territory manager may equip/unequip awards.
- Kept older November 22 banker-command behavior as explicitly historical; the active award-management flow is the protected main-inspector UI.

No runtime behavior changed.
