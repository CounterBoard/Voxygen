# Core Screen 03 — Profile: inspector tools and advanced settings audit

**Версия:** 0.1.  
**Дата:** 30 декабря 2026 года.  
**Статус:** source audit; не макет и не разрешение на реализацию.  
**Связанный аудит:** [CORE_SCREEN_03_PROFILE.md](./CORE_SCREEN_03_PROFILE.md).  
**Скриншоты:** [SCREENSHOT_EVIDENCE_AUDIT_2026-12-29.md](./SCREENSHOT_EVIDENCE_AUDIT_2026-12-29.md), прежде всего #13, #20, #21.

> **Layout lock:** все существующие панели остаются в текущем порядке, месте и составе. Визуальная проработка должна сделать их иерархию яснее, но не переносить, не объединять, не скрывать и не превращать административные инструменты в новые пользовательские разделы.

## 1. Scope и источники

Проверены:
- `src/App.jsx` — `ProfileScreen`, `MainInspectorPanel`, `ProfileSettingsModal`, `ProfileDisclosure`, `TreasuryCard`;
- `src/features/territory-awards/MainInspectorAwardManager.jsx`;
- `src/features/territory-awards/IssuedAwardsPanel.jsx`;
- `src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx`;
- `src/features/admin-tools/ManagedInspectorsPanel.jsx`;
- `src/features/admin-tools/ManagedUsersPanel.jsx`;
- `src/features/admin-tools/D1DiagnosticsPanel.jsx`;
- `src/features/settings/GlobalSettingsPanel.jsx`.

Audit focuses on visual structure and UI states, not server permissions or endpoint correctness. No endpoint, role, data, or behavior is changed.

## 2. Main inspector profile composition

В текущем `ProfileScreen` для `main_inspector`:
1. Identity card and two settings actions.
2. MainInspectorAwardManager replaces ordinary ProfileInventory / «Покупки».
3. MainInspectorGovernmentAppearancePanel (only if there are approved government territories).
4. Visible manager/resident territory panels, depending on accordion mode.
5. MainInspectorPanel at the bottom of the profile.
6. ProfileSettingsModal is opened from personal settings action; GlobalSettingsPanel is opened from separate global settings action.

The order is conditional on `profileAccordionMode`, and the ordinary/accordion variants must remain behaviorally equivalent. Government appearance cards appear only when approved government territories exist. A visual redesign must not expose inspector-only content to other roles.

## 3. Award catalog and issuance — MainInspectorAwardManager

**Current structure**
- Standalone Surface card titled «Награды».
- Telegram emoji-pack URL field and «Добавить» action in one row.
- Loading / empty pack catalog states.
- Packs are vertical sections, each with remove control, pack title, set name and emoji count.
- Expand/collapse control per pack.
- Expanded pack: 9-column sticker grid; selected sticker has mint border/soft fill and `aria-pressed`.
- Issuance form follows the pack list: approved territory selector, award name, date, full-width «Выдать награду».
- Error and success notice.

**Behavioral constraints**
- Removing a pack requires confirmation; already-issued awards keep their sticker icons.
- Sticker selection is single-select.
- Issuance requires sticker, approved territory, name and date.
- Successful issuance dispatches `voxygen:awards-changed` and refreshes territory data.
- Do not change URL semantics, date handling, award name max length, single-selection, or event refresh.

**Visual direction**
- Treat pack list as a catalog/navigation layer and issuance form as a separate task area, but preserve their current order and nesting.
- Sticker itself is the visual content. Avoid adding large tile captions or decorative surfaces that reduce grid density.
- Keep selected state visible beyond color alone (existing `aria-pressed` contract must remain).
- Destructive remove-pack control remains danger; adding pack and issuing award remain primary.
- Long pack names and set names wrap safely; grid must not overflow narrow viewport.
- Avoid an additional accordion level: existing per-pack expand/collapse is the only one here.

**QA states:** loading, no packs, one pack, many packs, expanded pack with many stickers, selected sticker, add in progress, remove confirm/cancel, issue form incomplete, issue loading, success, API error.

## 4. Government territory appearance

**Current structure**
- Rendered only if at least one approved government territory exists.
- One Surface card per approved government territory, title = territory name.
- Nested raised surface «Оформление территории».
- Banner color selector (ColorDot) and 72 px preview.
- Award section with 4-column inventory; each award button has name, pressed/equipped state and busy opacity.
- Loading, empty awards, error + retry, success notice.

**Visual direction**
- Keep each territory card visually tied to its territory name.
- Color selector should remain a compact palette, not a row of text buttons.
- 72 px banner preview is a real preview surface; do not increase its height or move it.
- Award grid is a selection control. Selected/equipped state must remain distinct from hover/focus and error.
- This is a main-inspector administrative panel, not the ordinary profile's territory-management appearance section. Preserve the difference.

**Behavioral constraints:** optimistic banner update with rollback on error; award placement busy state; event-driven refresh. No visual change may alter these flows.

## 5. MainInspectorPanel — administrative tools

This panel is appended after territory-related profile content. Its internal order is:

### 5.1 Managed inspectors

- Embedded first, above «Города».
- Loads inspector list; add by username or Telegram ID; list management and removal.
- Loading and mutation states; errors/notices are passed to parent panel.
- Do not redesign role-management semantics or expose this panel outside main inspector.

### 5.2 Cities

- Surface card with destructive-themed Trash icon, title «Города» and count.
- Empty state or rows of territory name, owner and coordinates.
- Per row actions: «Коорд.», «Редактировать», delete icon.
- Coordinate edit uses browser prompt and validates X/Z range.
- Edit opens SimpleModal containing CityManagementProfile in mainInspectorMode.
- Delete uses irreversible-action confirmation.

**Visual direction:** keep row identity first and secondary actions grouped after it. Coordinate and edit are neutral/admin actions; delete remains danger. Do not make delete the most visually dominant action. Long territory names and coordinates must wrap/truncate without hiding actions.

### 5.3 World map upload

- Existing `WorldMapUploadPanel` is mounted after Cities.
- Preserve exact upload/replace behavior, progress, errors and notices.
- It is a distinct map asset administration task; do not merge it into the city list.

### 5.4 Managed users

- Surface card with users icon, title «Пользователи», count.
- Add form: Minecraft nickname, Telegram ID, full-width add action.
- Empty state or list.
- Each user row shows nickname, Telegram username, Telegram ID, edit/delete actions.
- Edit mode replaces identity text with fields and Save/Cancel actions.
- Delete action is destructive; saving state blocks duplicate action.

**Visual direction:** user identity is the primary row content; Telegram ID remains secondary metadata. Edit and delete must be visually distinguishable and accessible by name. Do not make the identifier visually compete with nickname.

### 5.5 FAQ editor («ЧиВо»)

- Surface card, message icon, title «ЧиВо».
- Load status and load error with retry.
- Large textarea (9 rows) and full-width save action.
- Empty content is invalid; saving notice and parent error/notice states.
- FAQ text is shared content; treat as a content editor, not a simple setting.

**Visual direction:** preserve editor prominence and large text area. Error/disabled states must be explicit. Do not add a preview/editor split or move Save elsewhere in this phase.

### 5.6 City manager modal

- Opened from a city row.
- SimpleModal title «Управление городом · [name]».
- Contains CityManagementProfile in `mainInspectorMode`.
- This reuses the territory management component but has main-inspector-specific capabilities and context.
- Preserve modal and current embedded content; do not duplicate a second management interface.

### 5.7 Diagnostics D1

- Surface card with shield icon, «Диагностика D1» and «ТОЛЬКО ЧТЕНИЕ» marker.
- Explanatory copy states it inventories tables/indexes, large fields, screenshot storage, relations and potential issues; values and image contents are not exposed.
- Full-width action requests read-only report.
- Report includes status summary, findings/recommendations, four KPI tiles, and nested native details disclosures:
  - large data and settings;
  - screenshot storage;
  - tables/statuses/relations;
  - JSON details.
- Copy JSON action; clipboard fallback renders selectable textarea.
- Explicit note: not a backup; no rows changed/deleted.

**Visual direction**
- Preserve read-only marker and explanatory boundary; this is a safety-critical trust cue.
- Critical/attention/review/healthy status must be expressed with text and icon/state, not color alone.
- KPI tiles are a compact report summary, not new dashboard architecture.
- Long JSON and table names need overflow wrapping and internal scroll.
- Native details disclosure remains keyboard accessible.
- Do not hide report details behind a custom visual abstraction.

### 5.8 Issued awards

- Final panel in MainInspectorPanel.
- Star icon, title «Выданные награды», count.
- Loading/empty/list states.
- Rows show award icon, name, territory name/date, delete action.
- Deletion requires confirmation; successful delete updates list and territory data.

**Visual direction:** award icon and award name are primary; territory/date are metadata; delete remains destructive and visually secondary.

### 5.9 Shared feedback

- MainInspectorPanel has parent-level error and notice feedback, plus FixedToast.
- Several child panels have their own loading/error state.
- Avoid duplicate error banners if a child already owns the relevant state; do not remove a message without verifying its owner and retry path.
- Keep success and destructive feedback distinct and textual.

## 6. Global settings modal — GlobalSettingsPanel

Opened only from the second settings control in main inspector identity card. It is not the personal settings modal.

**Current content and order**
1. Modal title «Глобальные настройки», header save/close action.
2. Theme selector with previous/next arrows, name, description, indicator dots; swipe and keyboard arrow support.
3. Map zoom slider and current percentage.
4. Expiry date/time fields for temporary overrides.
5. Theme access controls: visibility and usernames per theme.
6. Active override statuses and actions to apply temporarily/permanently, clear or restore.
7. Loading/error/notice/busy states; effective user settings refresh after applying.

**Current visual primitives** include the same modal shell/scrim family, raised setting sections, primary/success actions, sliders, inputs and nested theme access disclosures.

**Visual direction**
- Clearly distinguish personal settings from global overrides; use explicit scope labels and expiry/status text.
- Temporary vs permanent action must not rely on color alone.
- Theme access rows should preserve visibility and username semantics.
- Do not move or merge controls with ProfileSettingsModal.
- Global settings must remain an inspector-only capability.

**Behavioral constraints:** expiry calculation, global settings payload, user effective settings refresh, theme access save, clear and permanent modes remain unchanged.

## 7. Administrative risk register

| Risk | Priority | Why |
|---|---|---|
| Admin tools look like ordinary user cards | P1 | Hides scope and consequence |
| Delete actions visually compete with normal actions | P1 | Accidental destructive interaction |
| D1 read-only boundary is weakened | P1 | Users may mistake diagnostics for mutating operation |
| Main inspector/global settings confused with personal settings | P1 | Scope and impact are different |
| Dense 9-column emoji grid overflows | P1 | Narrow Telegram WebView widths |
| Long user/territory names displace row actions | P1 | Row usability |
| Nested disclosures become too visually similar | P2 | Loss of hierarchy |
| Async error state has no obvious retry path | P1 | Recoverability |
| Temporary global override expiry is not obvious | P1 | Incorrect expectation of persistence |

## 8. QA matrix

- [ ] Main inspector with zero approved territories.
- [ ] Main inspector with multiple approved government territories.
- [ ] No emoji packs / one pack / many packs / long pack titles.
- [ ] Selected sticker / issue validation / issue success / API failure.
- [ ] Government banner change success and rollback after failure.
- [ ] Inspector list empty / loaded / add / remove / error.
- [ ] Cities empty / many / long names / coordinate validation / manager modal.
- [ ] Users empty / loaded / edit / cancel / delete confirmation.
- [ ] FAQ loading / load error / empty text / save / error.
- [ ] D1 loading / critical / attention / review / healthy / long JSON / clipboard fallback.
- [ ] Issued awards empty / many / delete confirm/cancel / failure.
- [ ] Global settings loading / active override / expired override / temporary / permanent / clear / theme access.
- [ ] 320 / 360 / 390 CSS px; landscape; safe area; long content.
- [ ] Keyboard and TalkBack labels/focus order; no destructive control without accessible name.
- [ ] Confirm every tool remains main-inspector-only.
- [ ] Confirm all current panel order and modal entry points are unchanged.

## 9. Implementation gate

This document completes the advanced inspector source audit only. It does not approve any code change. Before the Profile visual spec is approved:
1. Compare admin-specific visual states against actual current screenshots; current archive does not show all admin panels.
2. Create a visual hierarchy and component recipes without changing the order, location, dimensions or behavior.
3. Confirm role visibility and error/retry states.
4. Approve visual spec separately before implementation.

No code, CSS, API, database, role, finance, or production-data changes were made.
