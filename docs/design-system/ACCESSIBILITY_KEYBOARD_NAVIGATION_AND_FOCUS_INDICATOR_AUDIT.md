# Accessibility Audit: Keyboard Navigation, Tab Order and Focus Indicators

**Дата:** 30 декабря 2026 года  
**Статус:** bounded source-level audit; keyboard/browser/WebView runtime verification pending.  
**Scope:** keyboard handlers and custom ARIA widgets in core screens, shared focus CSS, date/time wheel, theme selector, map, modal controls and role-dependent read-only content. This is not a claim of exhaustive repository-wide keyboard certification.

## 1. Reviewed source snapshot

| Source | Blob SHA | Scope |
|---|---|---|
| `src/App.jsx` | `f92deec09c14ed274e9ee5a40a0e9fe1151bc32d` | theme selector keyboard behavior, root screen/modal navigation |
| `src/features/events/DateTimeFields.jsx` | `824297e7cea12f4bad1a7c752ca0fa6e8254ef8e` | custom listbox keyboard behavior |
| `src/features/world-map/VoxMap.jsx` | `08db2f14e23cefd0fcf57054376cf0da919f5eb8` | pointer/wheel map interaction and native marker controls |
| `src/features/settings/GlobalSettingsPanel.jsx` | `d2cafe39ffaf465a4d4739887a2696b7d2b644c1` | settings form controls and theme-access actions |
| `src/features/territory-management/CityManagementProfile.jsx` | `ce2443809a7b65c9d2cfda93d5d54ca7818ccd74` | read-only tab order and management controls |
| `src/features/territory-details/TerritoryDetail.jsx` | `a73dea49a2dc10478deea45ba3aa0e4bcf29f9ec` | detail actions and nested form controls |
| `src/theme/app-shell.css` | `9cdd0c868404b45270ebcf4c428e72dd6dc20377` | global input focus, .press focus-visible, segmented control focus |
| `src/theme/theme-tokens.css` | `8cb5e372d9aa9e3282ab5f31077ca55a973c7369` | theme-aware primitive focus-visible states |

## 2. Keyboard interaction inventory

### 2.1 Explicit keyboard handlers found
- Theme selector in App settings: a focusable `role=group` handles ArrowLeft/ArrowRight and steps through themes. Previous/next theme buttons are also native buttons with labels and disabled boundary states. Current theme name/description is in a polite live region.
- Main inspector sticker-pack URL input: Enter triggers add-pack action.
- Reviewed custom date/time listbox: no ArrowUp/ArrowDown, Home/End, PageUp/PageDown, Enter or Space handler found.
- Reviewed map viewport: pointer and wheel handlers; no keyboard pan/zoom handler found. Territory markers are native buttons and should remain keyboard activatable through native Enter/Space semantics.
- Reviewed modal implementations: no global Escape handler found in the bounded source review (see dialog/focus audit).

This list describes handlers in the reviewed components, not every keyboard handler in the repository.

### 2.2 Native control behavior to preserve
Native `button`, `input`, `select`, `textarea` and file input controls provide browser keyboard semantics. Avoid replacing them with clickable `div` elements or adding redundant key handlers that double-trigger native activation.

For every custom clickable element, verify it is a native control or has complete role, focusability, name, state and keyboard activation. A `role` attribute alone does not provide keyboard behavior.

### 2.3 Tab order
No explicit positive `tabIndex` sequence was identified in the reviewed core paths. The date listbox and theme selector group use `tabIndex=0`; normal controls rely on DOM order. Some read-only manager/member fields explicitly use `tabIndex=-1` and `pointerEvents:none`, as documented in the role/account-state audit.

Runtime verification must determine actual DOM order, including portals, conditionally rendered controls, hidden file inputs, overlays and dynamic lists. Do not infer the final tab order from source line order alone.

## 3. Focus indicator inventory

### Positive source patterns
- `.press:focus-visible` draws a 2px outline with offset and focus halo.
- `.atlas-segmented__option:focus-visible` draws a 2px outline.
- Theme-aware `.atlas-field-input`, `.atlas-segmented__option`, `.atlas-button` and `.atlas-icon-button` share a 2px focus-visible outline.
- Invalid theme-aware fields switch focus outline to danger color.
- Text inputs, textareas and selects remove the browser outline but apply border color and focus shadow on `:focus`.
- Theme selector group itself is focusable, but no dedicated focus-visible rule for the group was found in the inspected CSS.

### Risks to verify
- Generic buttons without `.press` or theme-aware primitive classes may not receive the shared focus indicator.
- CSS `:focus` field styling may appear for pointer focus as well as keyboard focus; verify it does not obscure invalid/error states or create ambiguous contrast.
- Custom slider styles and browser-specific range thumb focus need device/browser verification.
- Focus indicators must remain visible against every active Voxygen theme and inside overlays, including sticky/scrolling containers.
- Some custom icon controls may have an accessible name issue independent of visible focus; cross-reference role and dynamic-control audits.

## 4. Source-backed verification register

### A11Y-KEY-01 — custom date listbox lacks keyboard movement (P1)
The listbox is focusable and exposes `aria-activedescendant`/option roles, but the reviewed component has no keyboard handler. ARIA listbox semantics do not automatically implement arrow-key selection.

**Required E4/E5:** ArrowUp/Down, Home/End, PageUp/PageDown, Enter/Space, Tab/Shift+Tab; verify selection, scroll synchronization, active descendant and announcement. Cross-reference dynamic-controls audit A11Y-COL-01.

### A11Y-KEY-02 — map has no keyboard pan/zoom model (P1/P2)
Map viewport uses pointer gestures and wheel only. Markers themselves are native buttons; verify marker traversal and activation. The list/map screen alternative may provide a keyboard-accessible route to each territory, but its completeness and discoverability must be tested.

**Required E4/E5:** traverse all markers, Enter/Space activation, focus visibility, list alternative and keyboard-only completion of a territory-open journey. Do not add a new map toolbar or change map behavior as part of this audit.

### A11Y-KEY-03 — focus indicator coverage varies by class (P1 verification)
Shared CSS covers `.press`, segmented options and theme-aware primitives, while generic controls may use different styles.

**Required E4:** enumerate focusable controls on each core screen and modal, capture computed outline/border/shadow for keyboard focus in each supported theme, check clipping/occlusion and minimum visible area. E5 confirm with TalkBack and external keyboard where available.

### A11Y-KEY-04 — focusable theme group and nested buttons (P2 verification)
Theme selector group has `tabIndex=0` and contains previous/next buttons. ArrowLeft/Right is handled on the group; verify actual focus behavior when focus is on the group versus nested buttons and avoid accidental double navigation.

**Required E4/E5:** test Tab order into group and child buttons, ArrowLeft/Right from each focus target, Enter/Space on buttons, disabled boundaries, and live-region announcement after theme change.

### A11Y-KEY-05 — read-only fields excluded from tab order (P1 verification)
Member/read-only territory fields use `tabIndex=-1` and pointer suppression. Verify read-only values remain discoverable by screen reader browse/swipe navigation even though they are not tab stops.

Cross-reference `ACCESSIBILITY_ROLE_AND_ACCOUNT_STATE_MATRIX.md`.

### A11Y-KEY-06 — custom actions and native activation parity (P1 verification)
For each icon-only, disclosure, segmented, marker, gallery and award control, verify Enter/Space activation matches pointer behavior exactly once; verify no clickable non-semantic wrapper is the only activation target.

## 5. E4 deterministic keyboard test matrix

Run with synthetic fixtures and isolated local runtime:
1. complete Tab and Shift+Tab traversal for each core screen;
2. record every focus target, accessible name, role and state;
3. activate every control with Enter and Space where applicable;
4. verify native select, checkbox, radio, range and file input keyboard semantics;
5. test custom date listbox key model and active-descendant synchronization;
6. test theme group and nested previous/next controls;
7. traverse map markers and complete territory open via keyboard;
8. test all modal open/close paths, focus containment, Escape and return focus;
9. test disabled controls and ensure they are skipped/not activated as expected;
10. test read-only content and fields excluded from tab order;
11. repeat with long lists, validation errors, dynamic updates and async retry;
12. repeat at narrow viewport and with every active theme.

Record DOM order, accessibility tree, computed focus style, focused element, key sequence, action count, resulting UI state and fixture response.

## 6. E5 Telegram Android WebView and TalkBack

- TalkBack swipe navigation order across all core screens.
- External keyboard Tab/Shift+Tab and Enter/Space where supported.
- Arrow-key operation for custom widgets.
- Focus ring visibility in Telegram WebView.
- Theme switching announcement and focus behavior.
- Date/time listbox value announcement and day clamping.
- Marker traversal and territory selection.
- Modal entry, containment, close and return focus.
- Role-dependent read-only content and hidden actions.
- Focus after async list mutation, retry and screen transition.

Record device/Android, Telegram/WebView and TalkBack versions, input method, exact key/gesture sequence, spoken transcript, focused control and result.

## 7. Non-negotiable scope boundaries

This audit authorizes no changes to screen layout, DOM order, component placement, element dimensions, focus order, role visibility, permissions, map navigation, date/time behavior, modal workflow or business logic. It does not authorize adding keyboard shortcuts, changing tab order or introducing new navigation controls.

Any remediation must be separately proposed with exact component, key behavior, focus impact, geometry impact, role impact and regression plan, then explicitly approved.

## 8. Current status

Bounded source-level keyboard and focus-indicator audit recorded. No complete browser tab-order run, keyboard-only journey or Telegram Android WebView/TalkBack execution has been performed. Findings are source-level verification risks, not confirmed runtime defects. E4/E5 and visual implementation gates remain **BLOCKED**.
