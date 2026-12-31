# Voxygen — Visual Regression Baseline & Capture Protocol

**Версия:** 0.1  
**Дата:** 30 декабря 2026 года  
**Статус:** baseline protocol; runtime captures and measurements are pending.  
**Связанные документы:** VISUAL_UPGRADE_BLUEPRINT.md, SCREENSHOT_EVIDENCE_AUDIT_2026-12-29.md, CROSS_SCREEN_VISUAL_CONSISTENCY_AUDIT.md, SHARED_COMPONENT_VISUAL_BOARD.md, SHARED_COMPONENT_IMPLEMENTATION_ROADMAP.md.

> **Важно:** этот документ не утверждает, что regression screenshots, viewport measurements, geometry overlays или Telegram WebView QA уже выполнены. Он задаёт воспроизводимый протокол и связывает имеющиеся 21 screenshot с будущим baseline.

## 1. Purpose

До первого визуального implementation PR необходимо иметь исходное состояние, позволяющее выявлять непреднамеренные изменения:
- положения и размеров элементов;
- порядка и состава секций;
- межэлементных расстояний и выравнивания;
- текста, переносов, обрезки и scroll behavior;
- цветов, контраста, состояний и иерархии;
- доступности и взаимодействий;
- поведения на узких, широких и landscape viewport.

Baseline — не новый дизайн и не предложение изменить интерфейс. Это контрольная точка для сравнения «до / после».

## 2. Evidence classes

Не смешивать следующие типы свидетельств.

| Class | Evidence | What it proves | What it does not prove |
|---|---|---|---|
| E1 | Existing user-provided screenshot | Видимое состояние в конкретном кадре | Текущую версию кода, CSS geometry, другие роли/viewport |
| E2 | Source inspection at pinned commit | Условия рендера, props, размеры из CSS/source | Фактический layout на устройстве |
| E3 | Fresh runtime screenshot | Реальный рендер при записанных условиях | Поведение вне зафиксированной конфигурации |
| E4 | DOM/geometry measurement | Bounding boxes, computed styles, viewport | Screen-reader experience и качество жестов |
| E5 | Manual interaction/accessibility QA | Реальные сценарии, TalkBack, клавиатура, Android Back | Полное покрытие всех данных и устройств |

Каждый finding должен указывать evidence class. E1/E2 нельзя выдавать за E3/E4/E5.

## 3. Existing screenshot archive — E1 baseline

Исходный архив Screenshots.zip содержит 21 PNG из Telegram Android. Все кадры просмотрены и описаны в Screenshot Evidence Audit. Сохранять исходные файлы неизменными; не пересохранять, не обрезать и не использовать поверх них разметку как оригинал.

| ID | Existing frame | Baseline coverage |
|---|---|---|
| E1-01 | Territories — Map | Основная оболочка, заголовок, modes, map, markers, reset, bottom navigation |
| E1-02 | Territories — Recruitment empty | Empty state и сохранённое свободное пространство |
| E1-03 | Rating — Inspectors | Secondary selector, list row, curator/green ScoreBadge |
| E1-04 | Rating — Players | Secondary selector, list row, community/violet ScoreBadge |
| E1-05 | FAQ modal | Modal shell, content density, scroll |
| E1-06 | Add territory modal | Form order, fields, primary action |
| E1-07 | Visual | Identity/balance, cyan currency icon, filters, empty state |
| E1-08 | Events — create form top | Initial form structure and bottom navigation |
| E1-09 | Events — collapsed form/list | Collapsed disclosure and event card |
| E1-10 | Events — expanded create form | Full create workflow, cover, publish |
| E1-11 | Events — expanded card/reminder | Expanded card, reminder controls and actions |
| E1-12 | Events — edit | Edit workflow, cover controls, save/cancel |
| E1-13 | Profile — long screen | Profile and territory management groups |
| E1-14 | Territory page | Banner, ratings, donation, screenshots, residents, review |
| E1-15 | Territory page — published reply | Review and owner/manager reply state |
| E1-16 | Territory page — reply edit | Inline reply editor |
| E1-17 | Residents modal | Resident list and role labels |
| E1-18 | Donation modal | Currency balance, amount input and action |
| E1-19 | Award modal | Award sticker/icon, title and date |
| E1-20 | Profile settings | Theme, timezone, map zoom, accordion mode, notifications |
| E1-21 | Profile management crop | Territory management panels and treasury |

### 3.1 Evidence interpretation rules

- Purple territory ScoreBadge is the player/community rating, not gem currency.
- Green territory ScoreBadge is curator/inspector rating.
- Gem currency is cyan and separately visible in Visual/Profile/treasury contexts.
- Screenshot #7 only proves the visible Visual empty state; it does not prove populated, loading, error or purchase states.
- Screenshot #13/#21 do not prove all role-dependent profile/admin states.
- A screenshot of one accordion mode does not prove both modes or all expanded/collapsed combinations.
- Screenshots are evidence of captured appearance, not current live data.

## 4. Pinned runtime capture requirements — E3

Every fresh capture set must record:

| Field | Required value |
|---|---|
| Repository | CounterBoard/Voxygen |
| Branch | Exact branch name |
| Commit | Full SHA |
| Build | Build command/result and artifact identifier |
| App environment | Local/staging; never imply production if not used |
| Device | Manufacturer/model |
| OS | Android version |
| Telegram | App version |
| WebView | Android System WebView version when available |
| Viewport | CSS width × height |
| DPR | Device pixel ratio |
| Orientation | Portrait / landscape |
| Theme | Exact Voxygen theme |
| Account role | Exact test role/fixture |
| Data fixture | Stable fixture name and relevant state |
| Capture time | ISO-8601 with timezone |
| Capture ID | Unique identifier |

Do not put real user balances, personal Telegram identifiers, private messages or production personal data into shared baseline fixtures. Use controlled test data.

## 5. Viewport matrix

Capture at minimum:

| Profile | CSS viewport | Orientation | Purpose |
|---|---:|---|---|
| V320 | 320 × 700 | Portrait | Narrow-width stress |
| V360 | 360 × 800 | Portrait | Common compact Android |
| V390 | 390 × 844 | Portrait | Wider phone baseline |
| V844L | 844 × 390 | Landscape | Horizontal constraint and safe areas |

Record actual CSS viewport, not only physical screenshot pixels. Physical pixel dimensions and DPR must be stored separately.

If a target viewport cannot be produced on the available device, record the missing coverage explicitly. Do not extrapolate it from a different viewport.

## 6. Screen and state capture matrix

This matrix is the minimum capture plan. It is not a request to create new UI states or alter existing flows.

### Core Screen 01 — Territories / Map

- Main shell with Map mode selected.
- Map initial/ready state, marker-rich state, and map with no visible markers if supported by the fixture.
- Pan/zoom state and reset state.
- Recruitment mode with populated list and empty state.
- Rating mode: curator and community variants.
- FAQ and Add territory modals.
- Loading/error/retry states where implemented and reproducible.

**Geometry to protect:** bottom navigation, title/action row, mode switchers, map aspect/viewport, map controls, list row dimensions and modal bounds. Map canvas is specialized; do not normalize it to card geometry.

### Core Screen 02 — Territory page

- Normal territory and government territory.
- Banner, back and awards controls.
- Curator and community ScoreBadges.
- Donation visible/hidden by territory type.
- Additional info present/empty.
- Screenshot gallery empty/populated, upload pending/approved/rejected where reproducible, lightbox and delete permission states.
- Residents visible/hidden and modal with managers/residents.
- Rating form, cooldown, review composer, own review edit, published reply and reply edit.
- Error/retry and loading states where implemented.

**Geometry to protect:** banner height, overlay control positions, title/coordinates, metric row, donation action, section order, gallery flow, residents trigger, rating/review placement, modal and lightbox bounds.

### Core Screen 03 — Profile

- Identity card and settings entry.
- Inventory populated/empty/loading/error.
- Treasury: user balance and managed territory treasury where permitted.
- Territory management expanded/collapsed panels.
- Manager editable vs resident read-only states.
- Main-inspector-only tools and global settings.
- Both user-selected accordion modes.
- Personal settings modal: theme, timezone, map zoom, accordion mode, event notifications, per-territory notification toggles.
- Autosave pending/success/error/retry and restore defaults where reproducible.

**Geometry to protect:** identity card, inventory grid, treasury cards, territory panel order, disclosure header heights, settings modal bounds and fixed navigation. Do not collapse the ordinary profile and main-inspector tools into one generic state.

### Core Screen 04 — Visual

- Empty catalog and populated catalog.
- Tag and color filters selected/unselected.
- Balance and treasury switcher states where available.
- Item card: owned/unowned, price, discount, hidden/visible admin states.
- Main-inspector create/edit modal, reorder, hide/show, delete confirmation.
- Loading/error/recheck states where implemented.

**Geometry to protect:** filters, catalog columns, item artwork focus, card dimensions, admin controls and modal form order. Screenshot archive currently does not contain populated catalog evidence; fresh captures are required.

### Core Screen 05 — Events

- Create form collapsed/expanded.
- Empty and populated upcoming/past lists.
- Collapsed and expanded event cards.
- Date/time wheel in initial and changed values.
- Cover absent/present, upload/replace/remove.
- Reminder minutes/hours, set/updated/removed.
- Inline edit, save and cancel.
- Main-inspector management state.
- Validation, timezone readiness and error states where implemented.

**Geometry to protect:** form order, wheel columns and viewport, card layout, thumbnail dimensions, reminder row and inline editor placement. Do not replace the wheel picker or change event workflows.

## 7. Geometry measurement protocol — E4

For each representative screen and state, record:
- viewport width/height in CSS px;
- bounding box x/y/width/height for each key element;
- parent-child relationships and DOM order;
- computed font family, size, weight, line-height and letter spacing;
- padding, margin, gap, border width, radius and shadow;
- text line count, truncation and wrapping;
- scroll container dimensions and scroll position;
- fixed/sticky element offsets and safe-area insets.

### 7.1 Stable element identifiers

Prefer existing stable selectors or semantic roles. If selectors are absent, use a documented temporary measurement selector only in a test harness; do not add production attributes solely to satisfy the baseline without review.

For each measurement, include:
- element semantic name;
- selector/locator;
- parent context;
- expected count;
- source of expected dimensions (CSS/source or measured baseline);
- observed values;
- tolerance and reason.

### 7.2 Geometry invariants

Default expectation for a visual-only implementation PR:
- no element position changes;
- no width/height changes;
- no ordering or hierarchy changes;
- no altered wrapping that pushes adjacent elements;
- no changed scroll/fixed behavior.

Pixel-diff tolerance may account for rendering noise, but it must not hide a real layout shift. A visual diff threshold is not permission to change geometry.

## 8. Screenshot comparison protocol

For every implementation PR:
1. Capture the same fixture, role, theme, viewport and state before and after.
2. Keep raw screenshots lossless and unmodified.
3. Produce a side-by-side comparison.
4. Produce a 50% opacity overlay and a difference image.
5. Separate expected color/typography changes from geometry changes.
6. Review every highlighted region manually.
7. Record intentional visual changes and their approved scope.
8. Attach representative results to the PR.

Never use a single global pixel similarity score as the only acceptance criterion. Fonts, WebView rendering and antialiasing can create noise; geometry and interaction must be checked separately.

## 9. Accessibility and interaction QA — E5

For each changed component and affected screen:
- keyboard/tab order and visible focus;
- accessible name, role, value and state;
- TalkBack announcements and focus movement;
- touch target and actual hit area;
- disabled/loading/error announcements;
- contrast in all supported themes;
- Android Back and modal dismissal;
- keyboard opening, viewport resize and safe-area behavior;
- reduced motion where applicable;
- long Russian text, long names and large numeric values;
- scroll position preservation and no accidental background interaction.

A passing source-text test does not establish these properties. Record the device, OS, Telegram and WebView versions used for manual QA.

## 10. Baseline manifest template

Copy this record for every capture. Leave unknown fields explicitly marked PENDING; never guess.

~~~yaml
capture_id: PENDING
captured_at: PENDING
repository: CounterBoard/Voxygen
branch: PENDING
commit_sha: PENDING
build_result: PENDING
environment: PENDING
device_model: PENDING
android_version: PENDING
telegram_version: PENDING
webview_version: PENDING
viewport_css:
  width: PENDING
  height: PENDING
device_pixel_ratio: PENDING
orientation: PENDING
theme: PENDING
role_fixture: PENDING
data_fixture: PENDING
screen: PENDING
state: PENDING
source_evidence:
  screenshot_archive_id: PENDING
  source_files: []
artifacts:
  raw_screenshot: PENDING
  geometry_report: PENDING
  overlay: PENDING
  diff_image: PENDING
qa:
  visual_review: PENDING
  keyboard: PENDING
  talkback: PENDING
  touch: PENDING
  safe_area: PENDING
notes: []
~~~

## 11. Change classification

Classify every diff before acceptance:

- **Expected visual:** color, surface, border, typography or state treatment changed within approved visual spec.
- **Rendering noise:** antialiasing/font rasterization only; no semantic or geometry change.
- **Unexpected geometry:** position, size, spacing, order, wrapping or scroll change. Block PR.
- **Unexpected behavior:** changed interaction, permission, persistence, request or state transition. Block PR.
- **Coverage gap:** baseline or test missing. Do not claim verified.

## 12. Baseline completion gate

The baseline is considered ready only when:

- [ ] Source commit and build are pinned.
- [ ] E1 screenshots are preserved and indexed.
- [ ] Required E3 captures exist for all five Core Screens.
- [ ] V320, V360, V390 and landscape coverage is recorded or explicitly blocked.
- [ ] Relevant role fixtures are captured without private production data.
- [ ] Geometry reports exist for representative states.
- [ ] Before images, overlays and diffs are archived.
- [ ] Keyboard and TalkBack QA is recorded for interactive components.
- [ ] All missing states are listed; none are silently inferred.
- [ ] Baseline artifacts are linked from the first implementation PR.

**Current status:** E1 archive inventory exists. E2 source audits/specifications exist in PR #285. Fresh E3 captures, E4 geometry measurements and E5 manual QA are **pending**. This document does not mark the baseline complete.

## 13. Protected product invariants

The following must remain unchanged during visual-only work unless separately approved:
- screen structure, section order and element placement;
- control dimensions and touch/visual geometry;
- existing tabs, modes, accordion modes and navigation;
- role-based visibility and permissions;
- map gestures, zoom limits, coordinate system and tile behavior;
- rating semantics and distinction between curator/community/gem currency;
- territory, review, screenshot, award and donation workflows;
- Visual purchase, ownership and main-inspector controls;
- event creation, wheel picker, reminder and editing workflows;
- settings persistence and autosave;
- user-authored banners, artwork and Minecraft-formatted text.

## 14. Next execution step

Once the branch dependency is resolved and the project can be built from a pinned commit:
1. capture E3 for one representative state per Core Screen at V360;
2. capture V320/V390 and landscape for overflow-sensitive states;
3. measure the protected geometry for those states;
4. expand the capture set to the full state matrix;
5. attach the manifest and evidence to the first implementation PR.

No application implementation is authorized by this protocol.

## 10. Browser automation contract

The browser automation and screenshot/geometry runner is specified in [QA-6 — Browser Automation & Visual Regression Runner Contract](./QA_06_BROWSER_AUTOMATION_AND_VISUAL_REGRESSION_CONTRACT.md). QA-6 is a documentation contract only: no browser dependency, runner, E3 capture or E4 measurement has been implemented. E1/E2 remain the only completed evidence classes until a verified isolated runtime exists.
