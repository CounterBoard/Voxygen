# Events, discounts and territory awards spec refresh

Date: 2026-12-04

Updated `EVENTS_VISUAL_DISCOUNTS_TERRITORY_BANNER.md` to separate current behavior from dated UI history:

- Kept current event-date rules, visual-discount commands and territory banner fields.
- Replaced obsolete banker-chat award grant/removal commands with the current protected main-inspector pack/grant/delete UI and territory-manager equip flow.
- Replaced the obsolete `GET /api/telegram-emoji` integration with the current `GET /api/telegram-sticker` contract and linked the dedicated sticker-delivery specification.
- Marked November 2026 award UI notes as historical.
- Corrected the event-date/price-rounding regression-test reference.

No runtime code, routes or database schema changed.
