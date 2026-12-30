# Core Screen 03 — Profile: visual specification

**Версия:** 0.1.  
**Дата:** 30 декабря 2026 года.  
**Статус:** visual direction draft, based on source audit; ready for review, not implementation approval.  
**Source audit:** [CORE_SCREEN_03_PROFILE.md](./CORE_SCREEN_03_PROFILE.md).  
**Inspector audit:** [CORE_SCREEN_03_PROFILE_ADMIN_AUDIT.md](./CORE_SCREEN_03_PROFILE_ADMIN_AUDIT.md).  
**Screenshot evidence:** [SCREENSHOT_EVIDENCE_AUDIT_2026-12-29.md](./SCREENSHOT_EVIDENCE_AUDIT_2026-12-29.md).

> ## Non-negotiable layout lock
> This spec does not change screen structure. Keep the existing section order, positions, nesting, widths/heights, control sizes, spacing, scroll behavior, modal entry points, and content. Both normal and accordion profile modes remain. All current role-based visibility and capabilities remain. If an improvement requires moving, resizing, hiding, merging, or reordering an element, it is outside this spec and requires separate approval.

## 1. Visual concept: Profile as personal control center

Profile should feel like a personal workspace, not a second home dashboard. Its hierarchy is:
1. **Identity** — who the user is and their current verification/role state.
2. **Personal collection** — owned visual items / awards.
3. **Territory responsibilities** — management or resident view, including treasury where available.
4. **Inspector tools** — only for main inspector, clearly separated semantically from personal tasks.
5. **Preferences** — personal settings and, for main inspector only, global settings.

This hierarchy is a visual reading principle, not a request to change layout order. Use the existing surfaces and component boundaries to make current grouping easier to understand.

## 2. Shared design language

Use the existing Voxygen theme tokens and shared component recipes; do not introduce a parallel palette or local hex colors for new elements.

- Base: graphite surfaces and established theme surface levels.
- Primary: Voxygen violet for normal actions, focus and selected navigation.
- Mint/success: verified states, inspector/official status, equipped/selected award states and successful completion.
- Warning: pending verification, pending invitation, temporary override and caution.
- Danger: destructive actions, deletion, irreversible leave/remove operations and errors.
- Gem cyan: currency only. Never reuse it for community score or generic decorative accent.
- Text: Manrope/display for section titles and prominent numeric identity; Inter for body/labels; IBM Plex Mono for coordinates and technical identifiers where already used.
- Motion: use existing motion/easing tokens; avoid introducing new bouncy transitions or ambient animation.

Do not force every surface into a card. Preserve transparent embedded variants and current nested disclosure structure.

## 3. Component visual recipes

### 3.1 Profile identity card

**Keep:** current single identity card, avatar size 46 px, nickname and status placement, Telegram metadata line, 44 × 44 personal settings action and separate 44 × 44 main-inspector global settings action. Keep nickname claim field/action in the current conditional position.

**Visual direction**
- Nickname is the primary text anchor; role/verification is a secondary semantic line.
- Use status color with an explicit text label and icon where already present. Color alone must not encode verified/pending/inspector.
- Personal settings stays neutral/raised. Global settings remains separately recognizable as inspector/global scope; do not make both buttons identical.
- Telegram username/ID remains muted metadata.
- Avatar remains identity content; do not add rings/glows that compete with role status.
- For long nicknames/usernames, preserve the current row geometry and ensure safe truncation/wrapping.

### 3.2 Nickname claim

**Keep:** existing field then full-width submit action, current eligibility conditions, pending/error feedback.

**Visual direction**
- Field reads as editable input; action uses primary recipe.
- Pending and validation states are explicit text; errors use danger.
- Disabled state keeps button geometry and text legible.
- Do not turn verification into a multi-step wizard.

### 3.3 Purchase inventory

**Keep:** four-column square inventory grid, marker category before other items, contain image fitting, existing empty/loading/error content, ordinary surface and embedded transparent variant.

**Visual direction**
- Item image remains the hero. Use a consistent neutral tile and border.
- Selected/equipped state stays mint/success and must not be confused with focus or hover.
- Empty state is quiet; do not fill empty inventory with promotional placeholder art.
- Do not add item labels or a new category navigation unless already present.

### 3.4 Treasury

**Keep:** one card per territory, two adjacent balance surfaces, cyan gem icon/value, amount field and 120 px deposit action, current notice/error/busy behavior.

**Visual direction**
- Both balances are equal peers; keep the two-column relationship.
- Currency amount and gem icon use the protected gem-cyan semantic.
- Deposit remains a primary financial action; insufficient funds and API errors use text plus danger semantics.
- Busy state must not change field/button widths.
- Never confuse treasury cyan with curator/community ratings from Territory Page.

### 3.5 Territory management panels

**Keep:** same CityManagementProfile component and current manager/read-only variants; current field and action positions; current internal section sequence and conditional availability.

**Visual direction**
- Territory name is a local heading, not a second page title.
- Distinguish editable fields from read-only content: read-only content should not look like a disabled form control.
- Group actions by task using existing surfaces; avoid nesting more cards inside every row.
- Roster rows: avatar + nickname are primary; Telegram username secondary; role/action controls remain at the row end.
- Destructive remove/demote/leave actions use danger semantics; promote/equip/save actions use their existing success/primary semantics.
- Banner preview remains exactly 72 px; inventory remains four columns; award rows/cards retain current layout.
- Recruitment state (published/hidden/saving/error) must be textual, not color-only.

### 3.6 ProfileDisclosure

**Keep:** existing primary and secondary disclosure variants, exact current order, current 58 px / 44 px minimum header heights, aria-expanded/aria-controls, native hidden collapsed content and current chevron behavior.

**Visual direction**
- Primary disclosure = major profile group / territory.
- Secondary disclosure = sub-section within territory management.
- Use surface level and typography hierarchy, not additional borders/glows, to show nesting.
- Keep title and chevron in their existing positions.
- No new accordion level, no automatic expansion changes, no change to default collapsed state.
- Keep both profile modes user-selectable in settings.

### 3.7 Main inspector award catalog

**Keep:** pack URL + Add row, pack list and per-pack disclosure, 9-column sticker grid, selection state, territory/name/date issue form in current order.

**Visual direction**
- Catalog and issuance form should read as two task groups within the existing panel.
- Sticker artwork is the focal point; selected state remains mint + aria-pressed.
- Add/issue = primary. Remove pack = danger.
- Pack title and set metadata have different text emphasis.
- Do not enlarge the grid cells or reduce the nine-column density without separate layout approval.

### 3.8 Government territory appearance

**Keep:** per-government-territory card, color dots, 72 px banner preview, four-column award grid, existing loading/error/notice states.

**Visual direction**
- Banner preview should remain visually neutral except for the actual selected color/gradient.
- Color dots are controls; selected/focus states must be distinguishable.
- Equipped award uses mint, consistent with the rest of Voxygen's equipped-item language.
- Keep the government-specific section distinct from ordinary territory profile panels without inventing a new navigation layer.

### 3.9 Main inspector administrative tools

**Keep current order:** inspectors → cities → map upload → users → FAQ → city manager modal entry → D1 diagnostics → issued awards. Keep this entire area after territory content as it is now.

**Visual direction**
- Treat these as administrative tools, not ordinary profile settings.
- Section titles use a consistent heading pattern; icon semantics are stable.
- Neutral administrative actions (edit coordinates, open management) are visually secondary to section content.
- Delete actions remain danger and should never visually compete with primary action.
- Empty, loading and error states use the same shared vocabulary as the rest of the app.
- D1 card retains a clear «ТОЛЬКО ЧТЕНИЕ» marker and explicit explanation. Do not style diagnostics as a destructive maintenance console.
- Do not combine city management with user management or FAQ into a generic admin dashboard.

### 3.10 Global settings modal

**Keep:** separate entry point, modal, theme selector, timezone, map zoom, temporary expiry, theme access controls, apply/clear/restore actions and current order.

**Visual direction**
- Make the global scope explicit in heading/copy; keep personal settings separate.
- Temporary and permanent overrides must be understandable from text and expiry status.
- Primary and success action colors reflect the operation semantics, not decoration.
- The current theme selector's swipe and keyboard controls remain.
- Preserve internal scrolling and safe-area behavior; no extra modal tab navigation.

### 3.11 Personal settings modal

**Keep:** current modal, theme selection, timezone, map zoom, accordion preference, event and per-territory notification toggles, restore defaults and auto-save queue.

**Visual direction**
- Group headings and labels remain the guide through the current scroll order.
- Auto-save feedback must not imply that closing cancels queued changes; existing flush-on-close behavior remains.
- Switch state must be understandable via label, checked state and accessible announcement.
- Temporary global overrides should be visually identifiable as global and temporary without obscuring the personal fallback.
- Preserve theme swipe, arrows, keyboard operation and current safe-area scroll.

## 4. Semantic state matrix

| Meaning | Visual language | Must also include |
|---|---|---|
| Primary action | Voxygen violet | text label and focus |
| Verified / equipped / success | mint / success | explicit label or icon |
| Pending / temporary / caution | warning | status text |
| Destructive / irreversible | danger | clear action verb and confirmation where current |
| Currency | gem cyan | currency icon/label |
| Disabled | muted surface/text | legible contrast and disabled semantics |
| Loading | neutral status | progress/loading text |
| Error | danger | recovery/retry when current flow supports it |
| Read-only | normal text surface | clear absence of edit affordance, not low-contrast disabled input |

## 5. Geometry lock checklist

- [ ] Profile identity card: no reordering or resizing.
- [ ] Settings actions: two separate entry points remain.
- [ ] Inventory remains four columns.
- [ ] Treasury remains two balances side by side and 120 px deposit action.
- [ ] City management sections and roster order remain unchanged.
- [ ] ProfileDisclosure remains two existing variants and current nesting.
- [ ] Both normal and accordion modes remain.
- [ ] Main inspector tools remain after territory content and in current order.
- [ ] Emoji pack gallery remains nine columns.
- [ ] Government preview remains 72 px and awards grid four columns.
- [ ] Personal/global settings remain separate modals.
- [ ] Existing scroll containers, modal safe-area, and close behavior remain.
- [ ] No user capability, role visibility, endpoint or data semantics change.

## 6. Required visual review set

The current screenshot archive confirms profile identity/management and personal settings, but does not show all admin-only states. Before implementation, collect current screenshots or rendered captures for:
1. ordinary user profile, empty inventory;
2. manager profile with multiple territories and long content;
3. resident read-only profile;
4. profile in normal mode and accordion mode;
5. main inspector with empty and populated award catalog;
6. main inspector government appearance;
7. main inspector city/user/inspector management;
8. D1 report in healthy and attention/critical states;
9. personal settings with multiple territory toggles;
10. global settings with active temporary override and theme access controls.

Each capture should be at 320/360/390 CSS px where applicable, plus landscape/short viewport. Do not fabricate admin screenshots from placeholders and treat them as evidence.

## 7. Open visual decisions

1. **Identity status line:** keep current role/status color semantics; consider consistent icon/label alignment only if it does not move adjacent content.
2. **Main inspector global settings action:** preserve separate mint scope cue; final label remains accessible name, not icon-only meaning.
3. **Danger action hierarchy:** use consistent soft-danger treatment for row-level delete/remove controls; never replace existing confirmation.
4. **Nested admin surfaces:** prefer fewer visual layers where existing transparent embedded variants already exist; do not remove a surface that currently separates independent tasks.
5. **D1 severity presentation:** keep explicit status title and finding details; no status-by-color-only.

## 8. Acceptance criteria

- Existing screenshots can be overlaid before/after with unchanged block geometry.
- No section moved, reordered, resized, hidden or merged.
- Both profile modes render the same functional content and capabilities as before.
- Role-based sections are visible only to their current roles.
- No new visual token duplicates an existing theme token.
- Currency cyan is used only for currency semantics.
- Destructive, warning, success, primary and read-only meanings remain distinct.
- All existing state transitions, retry paths, confirmations and modal flows remain.
- Accessibility review covers keyboard, TalkBack, accessible names, contrast, focus return and touch targets.
- No code implementation begins until the visual spec is approved separately.

## 9. Implementation gate

This document establishes a visual direction and review checklist only. It does not authorize implementation. Any requested geometry change must be raised as a separate issue and explicitly approved. No code, CSS, theme token, API, database, role, financial or production-data changes were made.
