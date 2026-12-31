# Core Screen 05 — Events: source and screenshot audit

**Версия:** 0.1.  
**Дата:** 30 декабря 2026 года.  
**Статус:** source audit draft; visual specification follows separately.  
**Визуальная спецификация:** [CORE_SCREEN_05_EVENTS_VISUAL_SPEC.md](./CORE_SCREEN_05_EVENTS_VISUAL_SPEC.md).  
**Источники:** `src/features/events/Events.jsx`, `src/features/events/DateTimeFields.jsx`, `src/features/events/date-time.js`, `src/App.jsx`; tests `events-date-time.test.js`, `events-toast-ui.test.js`, `events-write-guards.test.js`, `event-reminders-service.test.js`, `events-service.test.js`, `event-deletion.integration.test.js`; screenshot archive #8–12.

> **Layout lock:** сохранить текущую структуру, порядок, вложенность, геометрию, расположение и размеры контролов, режим раскрытия формы, расположение карточек, порядок полей и существующие действия. Визуальная проработка не меняет правила публикации, редактирования, напоминаний, времени или прав.

---

## 1. Screenshot evidence

- **#8 — Events, create form top:** верхняя часть формы создания ивента.
- **#9 — Events, collapsed form and upcoming list:** форма создания свёрнута; ниже видна карточка предстоящего события.
- **#10 — Events, expanded create form:** раскрытая форма с обложкой и публикацией.
- **#11 — Events, expanded event card:** раскрытая карточка, выбор напоминания в минутах/часах, подтверждение, редактирование и переход на территорию.
- **#12 — Events, edit form:** редактирование существующего ивента, замена/удаление обложки, сохранение/отмена и переход к территории.

Снимки подтверждают перечисленные визуальные состояния. Они не подтверждают runtime доступность каждого действия для всех ролей, работу таймеров, timezone edge cases и все ошибки API — это проверялось по исходникам/тестам.

## 2. Screen composition

Current `EventsScreen` order:
1. Main create-event disclosure surface.
2. Timezone readiness/error notice, if settings are not ready.
3. «Создать ивент» header control (min-height 58 px) with plus icon and chevron.
4. Expanded `ProfileEventCreateForm` embedded content.
5. «Ближайшие ивенты» heading and count.
6. Upcoming event cards, chronological ascending.
7. «Прошедшие ивенты» section, only if any recent past event exists; newest first.
8. Page-level load/error feedback and notices.
9. Main-inspector-only `EventManagementPanel` appended after public event list.

No separate tabs or event calendar are present in this screen. Do not invent them.

## 3. Event lifecycle and visibility

**Current behavior**
- Events load from `/api/events`.
- Screen refreshes every 60 seconds and when document becomes visible.
- In hidden state, active fetch is aborted; stale responses are ignored by request version.
- Display window contains upcoming events and past events within the last 24 hours; older events are not shown in public list.
- Upcoming items sort ascending; past items sort descending.
- Clock is refreshed every 15 seconds and on visibility change.
- Event expansion state is externally controlled by `expandedEventId`.
- Only one event card is expanded at a time; toggling a card clears inline edit state first.
- Main inspector sees additional management panel at bottom.
- Event creator can edit own future event inline; past events cannot be edited.
- Event deletion requires `window.confirm`.

**Visual requirements**
- Upcoming vs past is expressed with date text/color and section hierarchy; past cards use slightly reduced opacity.
- Do not use opacity alone to communicate past state; retain explicit «Прошедшие ивенты» heading and readable date.
- Preserve event count and chronological order.
- Loading, empty, error and populated states must not cause unrelated blocks to jump.
- Do not introduce pagination/calendar tabs/filters or reorder sections.

## 4. Create-event disclosure

**Current implementation**
- Outer Surface card, border, radius 15 px, overflow hidden.
- Optional timezone status row at top.
- Header button min-height 58 px; plus icon in 34 × 34 px soft-primary tile; label; chevron.
- Disabled until timezone settings are ready.
- Form mounts inside disclosure with top border and horizontal padding 12 px.
- Successful publish collapses the create disclosure and reloads events.

**Screenshot evidence:** #8 and #9 show collapsed header; #10 shows expanded form.

**Visual requirements**
- Preserve one compact disclosure header; don't replace with a floating action button.
- Chevron/expanded state must remain clear and accessible via `aria-expanded`.
- Timezone not-ready/error status remains above the header and does not silently disappear.
- Expanded form remains within the same surface; no new modal or route.

## 5. Create-event form

**Current field order**
1. Title (max 160 chars).
2. Place selector: «Не указано» plus eligible territories as compact chips.
3. Start date/time wheel.
4. Coordinates.
5. Description (max 542 chars).
6. Cover label and file picker.
7. Optional filename and cover preview; remove cover action.
8. Full-width «Опубликовать ивент» button.
9. Validation/error and success feedback.

**Eligibility**
- Users can select territories they own, manage or reside in, subject to current filter.
- Government and pending territories are excluded from selectable places for ordinary users.
- Main inspector can select approved non-government territories and also has the «Не указано» option.
- Do not change visibility or territory eligibility in visual work.

**Date and publication constraints**
- Default date is rounded to next full minute.
- Wheel has day, month, hour, minute; no explicit year field in normal event creation.
- Date must be in the future and no more than two calendar months from creation-window start.
- Current timezone preference is used for event creation; timezone changes before user edits date can update default date.
- Account generation must be valid; idempotency request key is scoped to account incarnation.
- Editing form after a failed attempted publish clears the previous request key to avoid replaying a changed payload.
- Creation form drafts are intentionally session-only; legacy localStorage draft keys are removed, not restored.
- On successful publish, form resets and create disclosure collapses.

**Image**
- Accepts PNG/JPEG/WebP.
- Uses `readEventImage` helper.
- Shows filename and preview, remove cover action.
- Image preparation has its own busy state; publish disabled while busy.

**Visual risks / QA**
- Place chips wrap naturally; long territory names and many chips need narrow viewport testing.
- Wheel columns are touch-scrollable with 36 px rows, 108 px visible window, snap and settle logic.
- Selected wheel row uses primary-soft highlight and border; gradient fades top/bottom.
- Ensure selected value remains readable, not color-only.
- Native scrolling/inertia and pointer/touch settling require real Telegram WebView testing.
- Filename and cover preview must not overflow.
- Do not turn wheel into native select or text date input without explicit approval.
- Error and date-limit feedback are separate toasts/alerts; preserve their distinct meanings.

## 6. DateTimeFields / wheel picker

**Current implementation**
- `EventDateTimeFields` is a horizontal flex group with padding 8 px, surface background, border and radius 15 px.
- Normal event form: four columns — day, month, hours, minutes.
- Global expiry usage can include year, but that is outside this screen.
- Each `EventWheelColumn` label is centered, 10.5 px.
- Wheel viewport 108 px high; row height 36 px.
- Highlighted selected band: top 36 px, height 36 px, inset 4 px, radius 9 px.
- Listbox role, active descendant, keyboard focusable.
- Touch/pointer interaction defers selection until inertia settles; option click also selects directly.
- Day options adapt to selected month/year.

**Visual requirements**
- Keep four columns and their current order.
- Do not increase/decrease row height or visible wheel height as part of this visual pass.
- Preserve snap highlight, fade and scroll behavior.
- Focus indication must be distinct from selected row.
- Month labels may be longer than numeric columns; test Russian month names at 320 px.
- TalkBack should announce column label, option and selected state; keyboard support must be verified.

## 7. Event card — collapsed

**Current implementation**
- Surface card, border, radius 16 px, overflow hidden.
- Header button: full width, flex row, gap 12 px, padding 12 px.
- Thumbnail 64 × 64 px, object-fit cover, radius 11 px; if absent, Sparkles placeholder in raised surface.
- Main content: title 16 px display bold; optional place row; date/time row; coordinates row; optional reminder status.
- Right expansion glyph + / −.
- Upcoming event date uses primary; past event date uses muted text.
- Reminder sent state uses success color; pending reminder metadata uses muted text.

**Visual requirements**
- Thumbnail remains fixed 64 × 64 px; no change to card header composition.
- Title is primary, place/date/coordinates are metadata.
- Date/time remains the key event fact and should be easy to scan.
- Long titles and place names wrap safely without pushing expansion control off-screen.
- The plus/minus state must remain understandable and accessible via `aria-expanded`; do not rely on glyph alone if screen reader label is missing.
- Preserve empty image placeholder and event content.
- Do not add status badges unless they encode a real state already in source.

## 8. Event card — expanded

**Current content order**
1. Full-width cover (if present; max-height 220 px, object-fit cover).
2. Description (13.5 px, line-height 1.55, pre-wrap).
3. Reminder panel for future events only.
4. External event page action, if URL exists.
5. Inline edit for creator only, future events only.
6. Territory page action if event is attached to a territory available in current territory list.

**Screenshot evidence:** #11.

**Visual requirements**
- Cover stays first and is visually dominant.
- Description retains line breaks and Minecraft formatting.
- Reminder panel is visually grouped but not a new independent card stack.
- External page and territory page actions are full-width, same action family, distinct destination semantics.
- Edit action remains available only to event creator and only for future event; timezone readiness can disable it.
- Do not show edit/delete to non-creators or for past events.

## 9. Reminder controls

**Current implementation**
- Nested raised surface with Bell icon and heading «Напомнить об ивенте за».
- Existing reminder status line shows current lead time and whether sent.
- Two-column row: numeric input + segmented minutes/hours switch.
- Unit switch min-height 44 px; selected unit uses primary fill.
- Full-width confirm/save action min-height 44 px.
- Existing reminder adds full-width danger-soft «Удалить напоминание» action.
- Save validates positive safe integer.
- Reminder save updates local event data and resets input value.
- Removal clears reminder locally.
- If requested reminder time has passed, user receives notice rather than generic API error.
- Only upcoming events show reminder controls.

**Visual requirements**
- Preserve two-column input + unit selector; do not stack without separate approval.
- Selected unit must remain clear beyond text if labels are ambiguous.
- Input and unit switch remain equal row peers.
- Current reminder status is explanatory, not an error.
- Delete reminder is destructive and visually distinct from save.
- Busy state must not change dimensions.
- Keep grammatical Russian unit labels (minute/hour plural forms).
- No extra notification preferences or reminder presets.

## 10. Event inline editor

**Current implementation**
- Nested raised panel with primary border, radius 13 px, padding 10 px.
- Heading «Редактировать ивент» and 36 × 36 px danger delete control.
- Fields: title, place chips, date/time wheel, coordinates, description, cover replacement, preview, remove cover, error, save/cancel.
- Date can be changed only to future and within two months from edit-window start.
- If date is not changed, original timestamp/timezone are preserved.
- Selectable territories include current territory plus user's eligible territories; government excluded for ordinary user.
- Delete uses confirmation.
- Save/cancel remain at bottom in one row.

**Visual requirements**
- Preserve inline editing within expanded card; no modal conversion.
- Maintain field order and current nested panel border.
- Destructive delete remains in editor header; save primary, cancel neutral.
- Remove cover remains full-width danger-soft.
- Keep errors close to form and date limit as explicit notice.
- Long title/description and wheel need vertical scroll without page horizontal overflow.

## 11. Main inspector event management

**Current implementation**
- Rendered after public event list only for main inspector.
- Surface card titled «Управление ивентами», count.
- Event list rows show title/date, edit for future events, delete for all listed events.
- Selecting edit mounts editor inline beneath list.
- This is a separate management interface from public creator-only inline edit.
- Uses same date/time and image fields; place selector excludes government territories in management mode.
- Deletion confirmation; after delete list reloads.
- Empty state «Опубликованных ивентов нет».

**Visual requirements**
- Keep at bottom of screen and separate from public event cards.
- Distinguish admin list from public feed without creating a new navigation tab.
- Edit/delete row controls stay at the right; destructive delete remains danger-soft.
- Preserve inline editor insertion point and all current actions.

## 12. State matrix

| Area | States |
|---|---|
| Timezone | ready, preparing, load error + retry |
| Create disclosure | collapsed, expanded, disabled |
| Create form | pristine, invalid title, invalid date, busy image, publishing, success, error, date limit |
| Place | none, selected territory, long list, unavailable |
| Date wheel | scroll, settle, option click, month length change, focus |
| Event feed | loading, empty, upcoming, past, error + retry |
| Event card | collapsed, expanded, no cover, cover, long description |
| Reminder | none, draft, minutes, hours, pending, sent, save, delete, past-time notice, error |
| Inline edit | idle, editing, date changed, image replaced, cover removed, save, cancel, delete confirm, error |
| Admin management | loading, empty, list, edit, delete confirm, API error |
| Feedback | success toast, error banner, date-limit toast |

## 13. Accessibility and responsive QA backlog

- [ ] 320 / 360 / 390 CSS px; landscape and short viewport.
- [ ] Four wheel columns fit Russian month names without horizontal overflow.
- [ ] Wheel scroll/snap tested with touch, pointer, keyboard and TalkBack.
- [ ] Selected value and focus are visually distinct.
- [ ] Create header announces expanded/collapsed state.
- [ ] Event card header announces expanded/collapsed state and accessible event title.
- [ ] Long event title, place, coords, filename and description.
- [ ] Expanded cover respects viewport width.
- [ ] Reminder input/unit switch/save/delete all reachable and named.
- [ ] Save and delete busy states do not shift geometry.
- [ ] Modal is not introduced; inline edit remains in feed.
- [ ] Timezone ready/error state and retry.
- [ ] Test DST / IANA timezone helper cases and fixed UTC offsets.
- [ ] Verify two-month date limit at month-end and leap year.
- [ ] Confirm past events cannot be edited and only creator sees edit.
- [ ] Confirm main-inspector management appears only for main inspector.
- [ ] Confirm event create idempotency behavior is not affected by UI changes.
- [ ] Reduced motion and focus states.

## 14. Tests and their limits

Existing tests cover date/time conversion, fixed offsets and IANA zones, calendar month arithmetic, Russian pluralization, wheel source contracts, title-missing toast, event screen component ownership, idempotency keys scoped to account generation, reminder service lifecycle and write guards, deletion behavior, and repeated notice/toast revisions.

These tests do not prove actual visual rendering, touch scroll inertia, Android WebView geometry, TalkBack focus order, or screenshot fidelity. They must not be used as a substitute for manual visual QA.

## 15. Implementation gate

This is a source and screenshot audit only. Before visual proposal:
1. Compare screenshots #8–12 with the current runtime at 320/360/390 CSS px.
2. Capture empty feed, multiple events, no-cover, past event, reminder sent, and main-inspector management states.
3. Produce visual component recipes without changing the existing composition.
4. Preserve timezone, idempotency, creator permissions, reminder behavior and event date rules.
5. Approve visual spec separately before implementation.

No code, CSS, API, database, role, reminder or production-data changes were made.
