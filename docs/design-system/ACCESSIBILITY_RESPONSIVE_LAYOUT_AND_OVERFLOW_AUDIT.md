# Accessibility Audit: Responsive Layout, Long Content and Overflow

**Дата:** 30 декабря 2026 года  
**Статус:** bounded source-level responsive/overflow audit; rendered viewport, zoom and Telegram WebView measurements pending.  
**Scope:** long labels and identifiers, narrow layouts, fixed-width controls, truncation, wrapping, horizontal scrollers, modal sizing and dynamic content. No layout redesign is proposed.

## 1. Reviewed source snapshot

| Source | Blob SHA | Scope |
|---|---|---|
| src/App.jsx | f92deec09c14ed274e9ee5a40a0e9fe1151bc32d | profile, treasury, admin lists, modal, territory header and navigation |
| src/features/events/Events.jsx | 7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1 | event cards, titles, place, coordinates, reminder controls |
| src/features/territory-details/TerritoryDetail.jsx | a73dea49a2dc10478deea45ba3aa0e4bcf29f9ec | territory heading, banners, score/actions, error states |
| src/features/territory-management/CityManagementProfile.jsx | ce2443809a7b65c9d2cfda93d5d54ca7818ccd74 | members/managers, invites, actions, profile sections |
| src/features/customization/CustomizationScreen.jsx | 4b3b37c6f603090e5f86dc4ed9cebe08da2755bf | filter scroller, two-column cards, admin action cluster |
| src/features/admin-tools/ManagedUsersPanel.jsx | 365611b370b76140b1ba99dddbfd2a22bd3755d2 | long user identity and row actions |
| src/features/world-map/VoxMap.jsx | 08db2f14e23cefd0fcf57054376cf0da919f5eb8 | map viewport clipping and marker placement |
| src/theme/app-shell.css | 9cdd0c868404b45270ebcf4c428e72dd6dc20377 | root viewport and global responsive behavior |

This is a bounded component sample, not a complete scan of every rendered text node or all 543 repository tree entries.

## 2. Positive source patterns

- App root uses min-height:100vh with 100dvh enhancement.
- Main settings modal constrains width to the theme modal maximum, constrains height to a safe viewport calculation, and gives its content region vertical scrolling with overscroll containment.
- Territory title uses overflowWrap:anywhere with normal word breaking; it can wrap very long names rather than forcing a single line.
- Several identity/detail rows use minWidth:0 on flexible text containers, preventing long content from automatically expanding the whole flex row.
- Error/status rows allow text wrapping while keeping retry actions from shrinking.
- Visual catalog tag filters use an intentional horizontal scroller with non-wrapping chips.
- Map viewport intentionally clips tile content to the viewport.
- Many admin forms use full-width fields with boxSizing:border-box.

These patterns are useful but do not prove that every nested child can shrink or that horizontal overflow is absent at runtime.

## 3. Source-backed risk inventory

### A11Y-RESP-01 — fixed-width treasury action (P1 verification)
The treasury deposit row gives the action button a fixed 120px width/min-width, alongside an amount field. At narrow effective content widths or enlarged text, the row may become crowded or overflow.

**E4/E5:** 320/360 CSS px, maximum system font/display size, localized button label, field focus and keyboard visibility. Record actual client width and scroll width. No width change authorized.

### A11Y-RESP-02 — long city contact is ellipsized (P1 content-preservation verification)
The territory header's “Связь” line uses single-line overflow:hidden, ellipsis and white-space:nowrap. A long Telegram username/contact can be visually truncated.

**E4/E5:** long valid username, narrow screen, 200% zoom and TalkBack. Verify whether the complete value remains available in the accessibility tree and whether the truncation hides actionable information.

### A11Y-RESP-03 — profile metadata can be long (P1 verification)
Profile metadata combines Telegram username and numeric ID in a single small text line. No explicit wrapping rule is visible at that use site.

**E4/E5:** long username and large ID; verify wrap/overflow and no collision with adjacent settings controls.

### A11Y-RESP-04 — event cards with long title/place/coordinates (P1 verification)
Event title and place are placed in a flexible card row with a fixed 64px image. Place uses overflowWrap:anywhere; title relies on component/browser wrapping. Coordinate and date rows contain compact labels and icons.

**E4/E5:** long unbroken title, long place name, unusual coordinate string, large text, narrow screen; verify card remains readable and action/editor controls remain reachable.

### A11Y-RESP-05 — dense management rows (P1 verification)
Member/manager rows combine 32–34px avatars, flexible identity text and one or more action buttons. On narrow screens and enlarged text, action controls may consume much of the available width. Some identity lines include username and Telegram ID.

**E4/E5:** longest nickname, username and ID; one and multiple action controls; 320 CSS px and large font. Verify no overlap, clipped identity, or inaccessible action.

### A11Y-RESP-06 — two-column customization cards (P1 verification)
Customization catalog uses a fixed two-column grid with 10px gap. Cards contain images, names, prices, optional discount timers and a full-width purchase action. Admin mode adds an absolutely positioned cluster of reorder/edit/visibility/delete controls in the card's upper-right area.

**E4/E5:** 320/360 CSS px, long item name, large price, active discount, admin controls, large font and keyboard focus. Verify text/actions do not overlap image or each other; check card scroll width and focus visibility. This audit does not authorize changing the two-column layout.

### A11Y-RESP-07 — horizontally scrolling filter chips (P2 verification)
Catalog tag filters are intentionally horizontally scrollable, and chips are non-wrapping. The source does not establish a visible scroll affordance or keyboard-specific horizontal navigation.

**E4/E5:** keyboard focus through every chip, TalkBack swipe, touch scroll, focus of off-screen chip, selected state and narrow screen. Ensure all filters remain discoverable without changing the existing scroller behavior.

### A11Y-RESP-08 — ellipsis in compact identity/author labels (P2 content verification)
Several compact labels use explicit ellipsis and title, including author labels in screenshot-related UI. A title tooltip alone is not reliable for touch or screen-reader users.

**E4/E5:** inspect computed accessible name/full text, hover-only tooltip behavior and mobile touch. Identify whether truncation is decorative or hides meaningful author identity.

### A11Y-RESP-09 — modal safe-height and keyboard viewport (P1 verification)
Settings modal combines a calculated max-height with a vertically scrollable content region. Other modal paths use different max-height tokens and viewport constraints.

**E4/E5:** Android keyboard open/closed, visual viewport height changes, landscape, large font, nested content, bottom actions and safe-area insets. Verify no action is trapped below the keyboard and only the intended modal content scrolls.

### A11Y-RESP-10 — clipped map viewport and detail banners (P2 verification)
Map intentionally uses overflow:hidden; territory detail uses a banner image/gradient with overlaid territory name and coordinates. Long names and high-contrast map/banner imagery may affect legibility.

**E4/E5:** marker at viewport edges, long territory title, contrast over every banner recipe, large text and zoom. Verify map clipping does not hide controls and banner text remains legible. Do not remove intentional map clipping.

## 4. Content truncation and information-loss rules

For each source use of text-overflow:ellipsis, line-clamp, white-space:nowrap, fixed dimensions or overflow:hidden, record:
- exact text and whether it is essential to identify a person, territory, action, value or status;
- complete DOM text and computed accessible name;
- visible truncation and whether full text is available through an accessible interaction;
- keyboard, TalkBack and touch access to the full value;
- whether truncation is a deliberate compact visual treatment or accidental clipping.

A CSS title attribute is not, by itself, proof that the full content is available on touch devices or reliably announced by screen readers.

## 5. E4 deterministic responsive test matrix

Use isolated synthetic fixtures and pinned browser/DPR:
1. widths 320, 360, 380, 390, 448 CSS px and a wide baseline;
2. long Cyrillic, Latin, Minecraft formatting, emoji, RTL samples and long unbroken strings;
3. maximum plausible Telegram ID, username, territory/event/item name, coordinate and price;
4. font scaling/zoom at 100%, 200% and 400% where supported;
5. capture documentElement.scrollWidth/clientWidth, body scroll dimensions and each target container's bounding box;
6. identify unintended horizontal page scrolling separately from intentional chip/gallery scrollers and map clipping;
7. record line count, ellipsis, clipped bounds and whether full text remains accessible;
8. focus every control and verify it is not clipped by overflow/absolute overlays;
9. test modal height with keyboard viewport simulation and safe-area insets;
10. test admin/ordinary role variants and empty/loaded/error/long-content states;
11. test both portrait and landscape;
12. repeat with all current theme settings (currently only Vox registered).

Evidence includes fixture ID, viewport, DPR, zoom, computed font size, scroll/client dimensions, element rects, accessibility tree and screenshots.

## 6. E5 Telegram Android WebView device matrix

On physical Android, record Android, Telegram and WebView versions, display orientation, system font size, display size and TalkBack state.

Test:
- default, maximum font size, maximum display size and both together;
- portrait/landscape, on-screen keyboard open/closed;
- long Cyrillic and Latin labels, usernames, IDs, coordinates and names;
- event cards, territory detail, member management, customization cards and filter scroller;
- modal open, scroll to bottom, action activation and close;
- TalkBack traversal across truncated labels and horizontally off-screen chips;
- external keyboard focus on off-screen items and modal actions;
- no unintended horizontal page scroll, clipped critical text or unreachable controls.

Record spoken transcript, screen capture, scroll dimensions, exact fixture and successful task completion.

## 7. Scope boundaries

This audit authorizes no change to element order, screen layout, grid columns, component placement, dimensions, typography, overflow policy, navigation, modal workflow, business logic or permissions. Do not remove intentional horizontal scrollers, map clipping or compact ellipsis treatment without proving the user-facing information loss and proposing a minimal fix. No responsive redesign or structural reflow is approved.

## 8. Current status

Bounded source-level responsive/overflow audit recorded. No full browser viewport/zoom matrix or physical Telegram Android WebView test has been executed. Findings remain verification candidates, not confirmed runtime defects. E4/E5 and visual implementation gates remain **BLOCKED**.
