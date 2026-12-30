# Core Screen 04 — Visual: source and screenshot audit

**Версия:** 0.1.  
**Дата:** 30 декабря 2026 года.  
**Статус:** source audit draft; visual proposal follows separately.  
**Связанный Blueprint:** [VISUAL_UPGRADE_BLUEPRINT.md](./VISUAL_UPGRADE_BLUEPRINT.md).  
**Визуальная спецификация:** [CORE_SCREEN_04_VISUAL_INVENTORY_VISUAL_SPEC.md](./CORE_SCREEN_04_VISUAL_INVENTORY_VISUAL_SPEC.md).  
**Screenshot evidence:** [SCREENSHOT_EVIDENCE_AUDIT_2026-12-29.md](./SCREENSHOT_EVIDENCE_AUDIT_2026-12-29.md), screenshot #7.  
**Основной source:** `src/features/customization/CustomizationScreen.jsx`; supporting `src/features/customization/VisualColorPicker.jsx`, `src/features/territory-awards/TelegramSticker.jsx`, `src/App.jsx`.

> **Layout lock:** аудит не предлагает переставлять, скрывать, объединять или менять размеры существующих элементов. Сохраняются текущий порядок: page title → account balance/switcher → inspector-only create/recheck tools → filters → two-column catalog → item edit modal. Сохраняется и текущая роль-зависимая видимость.

---

## 1. Scope and evidence

Screenshot #7 показывает пользовательскую вкладку «Визуал»: заголовок, баланс с cyan gem icon, цветовые фильтры и пустое состояние каталога. Это подтверждает только конкретное состояние пустого каталога; оно не доказывает вид всех предметов, скидок, покупки, admin controls или account switching.

Runtime behavior below is verified from source, not from screenshot. Manual Telegram WebView QA has not been performed.

## 2. Screen composition

Current `CustomizationScreen` order:
1. Page title «Визуал».
2. Account balance surface; clickable account switcher only when multiple eligible accounts exist.
3. Main-inspector-only «Добавить визуал» form.
4. Main-inspector-only «Перепроверить достижения всех городов» action panel.
5. Combined tag filter row and main-inspector tag reorder controls.
6. Color filter row.
7. Two-column visual item grid.
8. Filtered-empty state and page error.
9. Main-inspector-only VisualEditModal for the selected item.

The user-visible catalog filters are shared, while management actions are main-inspector-only. No new tabs, navigation or grouping are proposed.

## 3. Account balance and account scope

**Current implementation**
- Account surface uses full width, Surface background, border, radius 16 px, padding 12 × 15 px, bottom margin 10 px.
- Left: account label and, when switchable, helper text «Нажмите, чтобы переключить счёт».
- Right: balance in 22 px bold display text and GemHex, cyan `--content-color-gem`.
- Account options: personal plus each manager territory treasury.
- Account switching is available only when more than one account exists and role is not main inspector.
- Main inspector sees personal account scope only.
- Balance has independent lightweight refresh on currency-changed event; full catalog reload is scope-aware and version-guarded.

**Screenshot #7** confirms the cyan gem currency mark and balance at top of Visual.

**Visual/QA requirements**
- Balance value is primary; account label is secondary but clear.
- Keep currency cyan semantically exclusive to gems/currency. Do not reuse it for selected filters or generic highlights.
- When switcher is interactive, its chevron/affordance should be visually apparent without changing card geometry.
- Long territory name must not collide with balance.
- Loading ellipsis must preserve alignment and avoid card width changes.
- Verify personal and treasury scopes separately.

**Do not change:** account eligibility, manager scope, main-inspector behavior, balance endpoint, purchase scope, refresh events.

## 4. Main-inspector create visual form

**Current implementation**
- Rendered only for `role === 'main_inspector'`.
- Surface card, padding 12 px, radius 16 px.
- Inputs: name, comma-separated tags, price.
- Checkboxes: «За достижение» and «Гос. терра».
- Government marker helper copy appears when selected.
- AchievementFields conditional group includes seven optional thresholds:
  - residents (founder/mayor included);
  - gems spent on city;
  - inspector score (0–10, 0.1 step);
  - player score (0–10, 0.1 step);
  - approved screenshots;
  - comments;
  - visuals in city inventory.
- ColorDot palette includes none + nine colors.
- Image file input and preview constrained to max 160 × 170 px.
- Full-width «Добавить визуал» action.
- Creation validates name, at least one tag; image is optional in create path (unlike edit path).
- Create action uses `--theme-color-status-warning`; in the checked theme token file this token aliases `--theme-color-status-success`, so the rendered color is success/mint rather than a distinct warning hue.
- Create action references the warning token, but the current token alias resolves to success/mint. This is a token-semantic mismatch to evaluate locally; do not alter the global token.

**Visual risks**
- This is a dense admin form embedded above the catalogue; don't style it like an ordinary catalog item.
- AchievementFields is a conditional nested surface with explanatory copy; keep clear grouping without moving it.
- «Гос. терра» is a visibility/system flag, not a decorative category. Its explanatory copy is essential.
- Price and achievement-gem thresholds are numeric/currency fields; don't confuse them with visual color selector.
- ColorDot selected state uses mint border; ensure keyboard focus is not mistaken for selection.
- File input native affordance and image preview need Android WebView verification.

**Do not change:** form field order, thresholds, payload, optional conditions, role visibility, image processing helper, validation or API.

## 5. Achievement recheck

- Main-inspector-only card after create form.
- Explanatory copy and full-width neutral button.
- Busy text «Проверка достижений…».
- Success notice reports checked cities, skipped cities without founder/mayor, newly awarded and errors.
- Action rechecks all approved territories through existing endpoint and reloads catalogue.

**Visual requirement:** keep the operation clearly separate from create visual and purchase. It is an administrative batch action, not a primary storefront CTA. Preserve full result text; don't reduce it to a generic success toast.

## 6. Tag and color filters

**Current implementation**
- One surface panel with horizontal, horizontally scrollable tag chip row.
- «Все» plus each category name.
- Selected tag: primary fill and contrast text; unselected: raised surface and muted text.
- Main inspector additionally sees adjacent up/down reorder controls per tag.
- Separate color row centered below tags.
- Color row: small «none / all» dot and all non-none ColorDots.
- Filtering combines tag AND color.

**Visual requirements**
- Preserve horizontal tag scrolling and selected/unselected semantics.
- Do not wrap tags into a new multi-line toolbar; it changes geometry and density.
- Keep color filter visually subordinate to tag filters but still understandable.
- ColorDot «none» means all colors in this filter, not an item with no color.
- For color-only selection, provide focus indication independent of selected mint border.
- Reorder controls are admin-only and should not visually compete with filter chips.
- Long tag names and large tag counts need horizontal scroll QA.

## 7. Catalog item card

**Current implementation**
- Two columns: `repeat(2,minmax(0,1fr))`, gap 10 px.
- Surface card, border, radius 14 px, padding 10 px, relative positioning.
- Preview area: 140 px height, centered, raised surface, radius 10 px; image object-fit contain and `imageRendering: pixelated`.
- Item name uses MinecraftText, 13 px bold.
- Price: 18 px display bold, cyan gem color and GemHex.
- If active discount exists: original price struck through, discounted price shown and remaining time text appears.
- Full-width action: «Купить» or «Получено» if owned.
- Main inspector sees overlay actions: reorder up/down (25 × 25), edit (36 × 36), visibility (36 × 36), delete (36 × 36).
- Main inspector catalogue includes government-marker items; regular users do not see them.
- Filtered-empty state says «Визуалов по выбранным фильтрам нет.»

**Visual requirements**
- Keep artwork as the card's focal point; preserve 140 px preview geometry and pixelated rendering.
- Maintain two-column grid; do not convert to horizontal list or masonry.
- Item name and price should remain visually distinct; price cyan is currency, not brand accent.
- Discount should be legible without letting countdown overpower discounted price.
- Owned state is not a purchase action; keep disabled semantics and existing label.
- Admin controls overlay the item card. Verify that controls do not obscure important artwork at narrow width; do not relocate without separate approval.
- The four admin control types need distinct accessible names and visible focus.
- Delete remains destructive; visibility toggle is neutral; edit is primary-soft; reorder is neutral.
- Long Minecraft-formatted names and prices must not overflow.
- Avoid additional badges unless they communicate a real state (discount, hidden, owned).

## 8. VisualEditModal

**Current implementation**
- Modal shell with overlay/scrim, width 100%, max width theme token, editor max-height and vertical scroll.
- Header title «Редактировать визуал» and close action.
- Fields: name, tags, price; achievement checkbox; government marker checkbox; conditional achievement thresholds; color selector; image file input and preview.
- Edit requires name, at least one tag, and image data.
- Save action currently uses warning semantic color.
- Animated close uses shared hook; click on scrim requests close.

**Visual requirements**
- Modal must remain scrollable within safe viewport; keyboard does not obscure save.
- Form hierarchy matches create form but title clearly indicates edit mode.
- Current image preview remains centered, contain, max 160 × 170 px.
- Destructive/close/save actions are distinct; save is a commit action, not warning.
- Validation errors remain adjacent to modal content and readable.
- Preserve close animation, scrim click, and existing modal behavior.

**Do not change:** edit field order, required image validation, API payload, close behavior or save semantics.

## 9. Sticker / award rendering dependency

Visual catalog itself uses ordinary item image data. Award/sticker rendering in territory/admin panels is provided by `TelegramSticker`:
- static image, TGS animation, WebM video;
- optional thumbnail preview;
- fallback emoji on media failure;
- loading/animation-ready/failure states.

This component is not a direct catalog item renderer, but its output appears in award-related screens and must remain visually consistent with the Voxygen inventory language. Do not add animated motion to every static catalog item.

## 10. State matrix

| Area | States |
|---|---|
| Account | personal, treasury scope, switchable, loading, load error |
| Catalog load | loading, success, empty, error |
| Create form | untouched, validation error, image preview, saving, success, failure |
| Achievement conditions | disabled, enabled, partial thresholds, all thresholds |
| Government marker | off, on with explanatory copy |
| Recheck | idle, busy, result summary, error |
| Tag filters | all, selected tag, long horizontal list |
| Color filters | all, each selected color |
| Item | available, owned, discount active, discount expired |
| Admin item controls | first/last order boundary, edit, hidden/visible, delete confirmation |
| Edit modal | open, long content, file selected, validation error, saving, save failure, closing |
| Media | image loaded, image failure, thumbnail fallback, sticker animation load/failure |

## 11. Accessibility and responsive QA backlog

- [ ] 320 / 360 / 390 CSS px; landscape and short viewport.
- [ ] Two-column item cards retain usable preview, name, price and CTA.
- [ ] Admin overlay controls do not overlap one another or cover essential content.
- [ ] Keyboard focus order through tag chips, color dots and item cards.
- [ ] Accessible names for reorder, edit, hide/show, delete and buy controls.
- [ ] Tag horizontal scroll works with touch and TalkBack.
- [ ] Selected tag and selected color announced beyond color alone.
- [ ] Native file picker and preview tested in Telegram WebView Android.
- [ ] Edit modal scroll, safe area, Android Back, focus return.
- [ ] Discounts: expired and active countdown; no stale display.
- [ ] Currency values and gem icons remain legible.
- [ ] Government-only items are not visible to ordinary users.
- [ ] Main-inspector create/recheck/manage actions remain role-restricted.
- [ ] Loading/error/empty states verified against actual backend responses.

## 12. Implementation gate

This is a source audit, not permission to change UI code. Before visual proposal:
1. Capture current non-empty catalog and main-inspector states.
2. Compare screenshot #7 with the current runtime for user catalog.
3. Produce visual component recipes while preserving exact geometry and order.
4. Resolve whether create/save actions should use primary violet instead of the current success/mint rendering (source references the warning token, which aliases success); no code change now.
5. Approve visual spec separately before implementation.

No code, CSS, theme token, API, database, role, financial or production-data changes were made.
