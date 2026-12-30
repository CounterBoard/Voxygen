# Core Screen 05 — Events: visual specification and component recipes

**Версия:** 0.1.  
**Дата:** 30 декабря 2026 года.  
**Статус:** visual direction draft; requires review before implementation.  
**Source audit:** [CORE_SCREEN_05_EVENTS.md](./CORE_SCREEN_05_EVENTS.md).

> **Absolute layout lock:** keep the existing page order, disclosure, field order, dimensions, card geometry, wheel columns, button positions, inline editing, reminder row and role-based visibility. This specification changes visual treatment only. No component may be moved, resized, hidden, merged, reordered or replaced.

## 1. Visual concept — event agenda

Events should read as a clear chronological agenda with one obvious creation entry point:
- creation is a contained task inside the existing disclosure;
- upcoming events are the primary feed;
- past events are a secondary, clearly labeled history;
- each event card exposes details only when expanded;
- reminder controls are subordinate to event content;
- editing remains inline and ownership-scoped.

Do not turn this into a calendar, timeline, multi-tab planner, or new modal workflow.

## 2. Shared design language

Use existing theme tokens and recipes:
- Primary violet: create, expand/focus, selected place/unit, save, open event actions.
- Mint/success: successful publish/save, reminder sent, confirmed completion.
- Warning: pending/readiness/caution only where it is a genuine warning; current token aliases must be checked before use.
- Danger: remove cover, delete event, remove reminder, destructive confirmation.
- Surface levels: page, card surface, nested raised panel; avoid excessive nested borders.
- Manrope/display for event titles and section headings; Inter for fields/metadata.
- Existing motion tokens for disclosure and modal transitions.

## 3. Component recipes

### 3.1 Create-event disclosure

**Keep:** outer card, 58 px min-height header, plus icon tile 34 × 34, label and chevron. Preserve collapsed default and existing expanded behavior.

**Visual direction**
- Header is a primary navigation-like disclosure row, not a CTA button filled purple.
- Plus tile remains primary-soft; label is high-emphasis text.
- Chevron is primary and tracks expanded state.
- Border divider separates header from embedded form.
- Timezone status stays above header; it should be visible but not louder than the creation entry point.
- Disabled state keeps text legible and clearly indicates unavailable until timezone settings are ready.

### 3.2 Create form fields

**Keep:** title → place chips → wheel → coordinates → description → cover picker/preview → publish.

**Visual direction**
- Use a single consistent field treatment across title, coordinates and description.
- Labels are persistent and separate from placeholder text.
- Place chips use primary-soft selected state and raised neutral unselected state; check/map-pin icon and `aria-pressed` remain.
- The «Не указано» choice remains a real place option, not an empty/no-selection error.
- Long territory chips wrap as they do now; don't add horizontal scroll or dropdown.
- Description retains line breaks and Minecraft text behavior.
- Keep cover preview as content, not decorative background.

### 3.3 Date/time wheel

**Keep:** four columns, 36 px rows, 108 px viewport, selected band, gradient fade, snap behavior and current touch settle logic.

**Visual direction**
- Selected row is the anchor; other values are muted but still readable.
- Selected band uses primary-soft fill and border; focus ring is separate.
- Month label remains smaller as currently defined; do not force all labels to same size if this harms fit.
- No extra calendar icon, date summary card, native picker or modal.
- Ensure all four columns fit at 320 CSS px; do not shrink row height to solve it.

### 3.4 Publish action and feedback

**Keep:** full-width primary publish action, icon, min-height 47 px, busy label, validation toasts, error alert, success toast.

**Visual direction**
- Publish is the strongest action in the form.
- Busy state uses label change without geometry shift.
- Missing title and date-limit feedback remain explicit messages; do not replace with generic form red border.
- Error alert is danger-soft with text; success is success.
- Keep publish disabled only for current busy/image preparation conditions; don't invent new disabled states.

### 3.5 Upcoming/past section headings

**Keep:** CalendarDays + «Ближайшие ивенты» + count; Check + «Прошедшие ивенты» + count.

**Visual direction**
- Upcoming heading has primary accent; past heading uses muted icon.
- Count remains quiet metadata at far right.
- Keep headings at current locations and sizes.
- Past events remain a distinct lower section; no tabs or collapsible history.

### 3.6 Collapsed event card

**Keep:** Surface card, 16 px radius, 64 × 64 thumbnail, title, optional place, date/time, coordinates, reminder line, expansion glyph.

**Visual direction**
- Title is the first scan target.
- Date/time is the most important metadata and keeps primary emphasis for upcoming events.
- Place is secondary; coordinates are tertiary.
- Thumbnail remains fixed 64 × 64 and cover-cropped; no new overlay badges.
- If no cover, retain Sparkles placeholder.
- Reminder line is a compact status, not another chip or card.
- Past event card remains readable; don't rely on opacity to indicate state.
- Expand/collapse glyph should remain visually distinct and accessible.

### 3.7 Expanded event content

**Keep:** cover → description → reminder panel → external page → creator edit → territory page.

**Visual direction**
- Full-width cover is the primary expanded visual.
- Description has comfortable reading contrast and line-height.
- External/territory actions use the same action family, but their labels stay explicit.
- Inline edit remains secondary to the content and appears only under current permission/date rules.
- Keep nested panel separation subtle; do not wrap every button in a new card.

### 3.8 Reminder panel

**Keep:** raised panel, Bell heading, current reminder status, numeric input + minutes/hours segmented switch, save/confirm, danger delete.

**Visual direction**
- The panel is subordinate to event details but visually grouped.
- Input and unit switch remain equal row peers.
- Selected unit uses primary fill; unselected unit remains readable.
- Existing reminder status is explanatory success text, not a banner.
- Save is primary; remove reminder is danger-soft.
- Keep Russian plural labels as supplied by helper.
- No presets, toggles, or new reminder types.

### 3.9 Inline event editor

**Keep:** nested raised panel, heading, delete icon, same field order, place chips, wheel, cover replace/remove, error, save/cancel.

**Visual direction**
- Editor should read as a temporary edit state of the expanded card, not a separate screen.
- Primary border communicates active editing; avoid excessive glow.
- Delete control is danger-soft and stays in the heading row.
- Save is primary; cancel neutral.
- Remove cover remains full-width danger-soft.
- Busy/error states must not collapse or reorder the form.

### 3.10 Main inspector management panel

**Keep:** appended at bottom, title/count, list rows, edit/delete controls, inline editor.

**Visual direction**
- Clearly administrative, but visually consistent with the rest of Events.
- Title/date are row content; edit and delete controls are secondary actions.
- Delete remains danger-soft; edit remains primary-soft.
- Empty state is quiet; error and notice text are distinct.
- Do not move admin panel above public events or merge it with the create form.

## 4. Semantic state board

| State | Visual language | Required signal |
|---|---|---|
| Timezone preparing | muted neutral | explicit status text |
| Timezone error | danger | retry action |
| Create collapsed/expanded | primary icon + chevron | aria-expanded |
| Selected place/unit | primary-soft | check/selected text + aria-pressed |
| Upcoming event | primary date | explicit date/time |
| Past event | muted date | past section heading |
| Reminder pending | muted metadata | lead-time text |
| Reminder sent | success | explicit sent label |
| Save/publish busy | primary action with busy label | stable geometry |
| Validation/API error | danger-soft | message text |
| Delete/remove | danger-soft | destructive verb + current confirmation |
| Disabled | muted opacity | disabled semantics, legible text |

## 5. Geometry lock checklist

- [ ] Create header remains 58 px minimum.
- [ ] Create form remains inside current disclosure.
- [ ] Field order unchanged.
- [ ] Four wheel columns remain day/month/hour/minute.
- [ ] Wheel row 36 px, viewport 108 px, selected band unchanged.
- [ ] Event card thumbnail remains 64 × 64 px.
- [ ] Event card title/place/date/coordinates/reminder order unchanged.
- [ ] Expanded content order unchanged.
- [ ] Reminder input/unit remains two columns.
- [ ] Inline edit remains within expanded card.
- [ ] Main inspector management remains at bottom.
- [ ] Upcoming/past section order unchanged.
- [ ] No new calendar, tab, filter, modal, drawer or preset control.

## 6. Required visual review captures

Existing archive #8–12 provides useful visual evidence. Before implementation, collect current captures for:
1. create disclosure collapsed with timezone ready;
2. create disclosure disabled/preparing and timezone error;
3. create form with all fields and no cover;
4. create form with cover preview and long territory chip list;
5. wheel selected state and focus state at 320 px;
6. multiple upcoming cards with and without covers;
7. past event card;
8. expanded event with long description and reminder absent;
9. reminder pending, sent, save busy, delete confirm/error;
10. creator inline editor with cover and without cover;
11. non-creator view with no edit action;
12. main inspector management list and editor.

Do not treat placeholders or synthetic admin examples as screenshot evidence.

## 7. Accessibility and responsive acceptance

- [ ] All visible text and icons retain sufficient contrast in all themes.
- [ ] Disclosure headers expose expanded state.
- [ ] Event cards have meaningful accessible names and keyboard focus.
- [ ] Wheel listbox announces active option and supports keyboard.
- [ ] Wheel selected state and focus state are separate.
- [ ] Place chips and minute/hour switch announce selection.
- [ ] Reminder input has accessible name.
- [ ] Delete controls have explicit accessible names.
- [ ] Focus remains visible inside nested scroll regions.
- [ ] 320 / 360 / 390 CSS px; landscape and short viewport.
- [ ] No horizontal overflow from month names, long territory names, coords or description.
- [ ] Android Back, TalkBack and WebView touch inertia tested.
- [ ] Reduced motion respects shared tokens.

## 8. Open decisions

1. **Collapsed event plus/minus glyph:** current glyph is text-like; verify screen-reader label. Do not change control geometry.
2. **Past-card opacity:** verify readability across all themes and image types; do not change past/upcoming grouping.
3. **Wheel focus:** selected band currently uses primary-soft; confirm keyboard focus ring is separately visible without changing row size.
4. **Long place chip wrapping:** test maximum real territory names; any change to wrap/scroll behavior requires separate approval.

## 9. Implementation gate

This spec is a visual proposal only. No code, CSS, date/time logic, API, database, role, event lifecycle or reminder behavior may change until explicit approval. Any geometry issue must be documented separately and agreed before modification.
