# Profile accordion mode preference

**Date:** 2026-12-18  
**Status:** implemented

## Summary

Added a personal «Режим аккордеонов» toggle immediately below the map-zoom control in profile settings. The hint is «Делает вкладки профиля разворачиваемыми». The option is off by default. When enabled, it activates the previously archived profile disclosure hierarchy; when disabled, profiles retain the existing flat layout.

## Preference and compatibility

- `user_preferences.profile_accordion_mode` stores the per-account value as `0` / `1`.
- New rows and existing installations default to `0` through the additive user-preferences initializer migration.
- `GET /api/user-settings` exposes `profileAccordionMode` as a boolean.
- `POST /api/user-settings` persists the boolean. An older client that omits it preserves the value already stored.
- «По умолчанию» turns the option off.

## Enabled profile structure

- «Покупки».
- Per city: «Управление городом: …», immediately followed by «Казна: …».
- Inside city management: «Основатели/мэры», «Жители», «Оформление территории», «Набор».

Primary disclosures use the archived 58 px / 18 px / 800 layout; secondary disclosures use the 44 px / 13 px / 700 layout. Both have a left `ChevronDown`, accessible expanded state and lazy content mounting. Once opened, content is retained while collapsed to preserve child state.

The main-inspector award and government appearance panels keep their separate existing presentation. Role permissions, city APIs, request payloads and treasury idempotency are unchanged.

## Verification

Automated tests cover settings serialization, default-off behavior, legacy-client omission, toggle placement and enabled/disabled profile rendering. The final pull-request CI run passed all 922 tests, frontend build, Worker syntax validation and Wrangler dry-run.


## Follow-up corrections (2026-12-22)

- Accordion content is mounted when the profile opens; collapsing a disclosure only hides its content and does not defer profile requests until expansion.
- City-management accordion headings show only the city name.
- Unneeded heading dividers are omitted from «Покупки», city management, treasury, «Жители» and «Набор». Duplicate inner dividers were removed from «Основатели/мэры» and «Оформление территории».
- Settings spacing and sticky-header opacity were corrected. Separators appear only between two or more territory-notification rows.
