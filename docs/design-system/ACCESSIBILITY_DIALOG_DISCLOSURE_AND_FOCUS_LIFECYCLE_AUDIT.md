# Accessibility Audit: Dialogs, Disclosures and Focus Lifecycle

**Дата:** 30 декабря 2026 года  
**Статус:** source-level audit; keyboard, browser accessibility tree and TalkBack execution pending.  
**Scope:** modal overlays, nested overlays, lightbox, profile accordion/disclosures, global settings expansion and return-focus behavior.

## 1. Reviewed source snapshot

| Source | Blob SHA | Scope |
|---|---|---|
| `src/App.jsx` | `f92deec09c14ed274e9ee5a40a0e9fe1151bc32d` | SimpleModal, AddTerritoryModal, ResidentsModal, Lightbox, ProfileDisclosure, ProfileSettingsModal, root modal mounting |
| `src/features/settings/GlobalSettingsPanel.jsx` | `d2cafe39ffaf465a4d4739887a2696b7d2b644c1` | global settings overlay and theme-access expansion |
| `src/features/territory-management/CityManagementProfile.jsx` | `ce2443809a7b65c9d2cfda93d5d54ca7818ccd74` | nested disclosures and manager/roster modal entry points |
| `src/features/territory-details/TerritoryDetail.jsx` | `a73dea49a2dc10478deea45ba3aa0e4bcf29f9ec` | award, resident, donation modals and lightbox mount |

## 2. Dialog implementations

### 2.1 Shared SimpleModal
- Rendered with React portal into `.atlas-root` (fallback `document.body`).
- Backdrop click calls `requestClose`; inner surface stops propagation.
- Header includes a close button with explicit “Закрыть окно” label.
- Source does not set `role="dialog"`, `aria-modal="true"`, `aria-labelledby` or `aria-describedby`.
- Reviewed implementation has no explicit initial-focus placement, focus trap, Escape-key handler, or return-focus restoration.
- Animated close calls parent callback after 175ms.

### 2.2 AddTerritoryModal
- Uses an overlay and scrollable modal surface, with viewport listeners for visualViewport resize/scroll.
- Close button is named “Закрыть окно”; backdrop click closes.
- No dialog role/modal semantics or explicit focus lifecycle found in reviewed component.
- Submission closes modal before request result; this is separately documented in the state-transition audit. Do not change that workflow here.

### 2.3 ResidentsModal
- Overlay click closes; inner panel stops propagation.
- Heading is plain text; close control is an IconButton labelled “Закрыть окно”.
- Resident removal and invite cancellation controls are icon-only in reviewed inline markup and do not have explicit accessible labels.
- No dialog semantics, focus trap, Escape handling or return-focus behavior found in reviewed component.

### 2.4 GlobalSettingsPanel
- Overlay click closes; close button has explicit label.
- Header is plain text, not programmatically associated with a dialog.
- No explicit dialog role/modal semantics or focus lifecycle found.
- It contains a nested theme-access expansion described below.

### 2.5 Lightbox
- Full-screen overlay closes on backdrop click and has a named close button.
- Body scroll is locked while mounted and reset to empty string on unmount (QA-6 §20 cross-reference).
- Swipe navigation is implemented for touch; source review found no keyboard ArrowLeft/ArrowRight navigation.
- No dialog semantics, focus trap, Escape handling or explicit focus restoration to the originating thumbnail found.
- Zoom state changes visually; announcement of zoom state is not explicit in reviewed markup.

### 2.6 Nested modal/overlay paths
- Root profile and territory screens can mount modal components conditionally.
- Admin territory manager path can open a city-management modal that itself contains actions opening other modal surfaces (e.g. residents/selection flows); nested overlay stacking must be tested with actual z-index/portal topology.
- SimpleModal uses z-index 200, Lightbox 80, ResidentsModal 60, GlobalSettingsPanel 140. Different overlay types therefore do not share one guaranteed stacking order; do not infer correct nested behavior from z-index values alone.
- Verify whether an inner modal can be visually covered by an outer overlay, whether backdrop clicks close one or multiple layers, and whether body scroll state is restored correctly.

## 3. Disclosure and accordion patterns

### 3.1 ProfileDisclosure
- Native button, accessible name from visible title, `aria-expanded`, `aria-controls`, and stable generated content ID.
- Content uses the native `hidden` attribute while collapsed.
- Primary and secondary visual variants have different minimum heights; preserve existing geometry.
- This is a positive disclosure pattern. Verify TalkBack announces expanded/collapsed and hidden descendants leave the accessibility tree.

### 3.2 Embedded CityManagementProfile sections
- When embedded, managers, residents, territory appearance and recruitment sections use ProfileDisclosure.
- When not embedded, CityProfileSection renders a static title/content group rather than a disclosure.
- This mode difference is intentional source behavior; do not make all sections expandable or collapse them as a redesign.

### 3.3 Global theme-access expansion
- Each theme name is a button that toggles `expandedThemeId`.
- Unlike ProfileDisclosure, the button does not expose `aria-expanded` or `aria-controls`.
- Expanded content contains visibility explanation, user list textarea and save button.
- Verify whether icon/title and surrounding text communicate state; source-level ARIA state is absent.

## 4. Source-backed risks

### A11Y-DLG-01 — modal semantics absent (P1 verification)
Shared SimpleModal and several custom overlays lack explicit dialog role, modal state and programmatic title association. The visual appearance of a modal does not guarantee assistive technology treats it as a dialog.

**E4/E5:** inspect computed role/name, screen-reader entry/exit behavior, background traversal and modal announcement for each overlay variant.

### A11Y-DLG-02 — focus is not explicitly managed (P1 verification)
No explicit initial focus, focus containment, focus restoration or Escape handling was found in the reviewed implementations. Browser/WebView may provide some incidental behavior, but it must not be assumed.

**E4/E5:** record active element before open, first focus after open, Tab/Shift+Tab boundaries, background focusability, close via button/backdrop, Escape and final focus target.

### A11Y-DLG-03 — nested overlay stack (P1 verification)
Different overlays use different z-index values and close through independent callbacks. Nested paths may produce incorrect visual stacking, backdrop behavior or scroll restoration.

**E4/E5:** open nested modal paths using synthetic data, interact with top layer, close inner layer, then outer layer; capture DOM stacking, focus, body overflow and event propagation after each step.

### A11Y-DLG-04 — Lightbox keyboard parity (P1 verification)
Lightbox has touch swipe and close button, but no source-level keyboard arrow handler for previous/next image.

**E4/E5:** verify whether image navigation is possible by keyboard and whether there is an accessible alternative. Do not add keyboard controls without an approved minimal proposal.

### A11Y-DLG-05 — global theme disclosure state missing (P2 verification)
Global theme-access toggle button does not expose `aria-expanded` or `aria-controls`, unlike ProfileDisclosure.

**E4/E5:** capture computed state before/after expansion and verify screen-reader feedback. A remediation would be a small semantic addition, but still requires separate approval.

### A11Y-DLG-06 — icon-only actions in ResidentsModal (P1 verification)
Resident removal and pending-invite cancellation controls are icon-only and lack explicit accessible labels in reviewed inline markup.

**E4/E5:** inspect computed accessible names and whether row/person context is associated with each action. Confirm action confirmation and outcome feedback.

### A11Y-DLG-07 — zoom and lightbox state announcements (P2 verification)
Zoom state and current image position are not explicitly announced in reviewed component. Verify whether image alt/context and button labels are sufficient; do not add announcements that cause noise.

## 5. E4 deterministic browser matrix

For each modal variant (SimpleModal, AddTerritoryModal, ResidentsModal, GlobalSettingsPanel, Lightbox, profile settings):
1. capture active element before opening;
2. open using keyboard and pointer;
3. inspect role/name/modal semantics and accessibility tree;
4. record initial focus target;
5. press Tab and Shift+Tab through all controls;
6. attempt to focus/click background controls;
7. press Escape and record close behavior;
8. close through explicit close button;
9. close through backdrop where supported;
10. record focus target and scroll state after close;
11. repeat with delayed async content and validation error;
12. repeat nested modal path and close inner/outer in both supported orders.

For disclosures:
- keyboard activate collapsed and expanded state;
- verify `aria-expanded`, `aria-controls`, hidden subtree and focus;
- collapse while focus is inside expanded content;
- switch between profile accordion mode and static mode;
- test global theme access expansion and collapse.

## 6. E5 Telegram Android WebView / TalkBack

Run on the actual supported Telegram Android WebView:
- modal announcement and heading/name;
- TalkBack focus enters the overlay and does not wander behind it;
- close action and return focus to opener;
- Escape with external keyboard if supported;
- nested overlay reading order and close sequence;
- backdrop dismissal with touch without accidental close while interacting inside;
- body/background scroll containment and restoration;
- disclosure expanded/collapsed announcement;
- focus when collapsing a section containing the current focus;
- lightbox close/next/previous/zoom and return to originating thumbnail.

Record Android, Telegram, WebView and TalkBack versions, device, exact flow, accessibility tree or equivalent evidence, spoken transcript, focus sequence and source commit.

## 7. Priority and evidence handling

| ID | Priority | Source evidence | Runtime status |
|---|---|---|---|
| A11Y-DLG-01 | P1 | Dialog semantics absent in reviewed modal roots | Not tested |
| A11Y-DLG-02 | P1 | No explicit focus/escape/return lifecycle found | Not tested |
| A11Y-DLG-03 | P1 | Multiple overlay implementations/z-index layers | Not tested |
| A11Y-DLG-04 | P1 | Lightbox touch navigation; no keyboard arrow handler found | Not tested |
| A11Y-DLG-05 | P2 | Theme expansion button lacks expanded/controls attributes | Not tested |
| A11Y-DLG-06 | P1 | Resident/invite icon controls have no explicit labels | Not tested |
| A11Y-DLG-07 | P2 | Zoom/current-image announcement not explicit | Not tested |

Source findings must be reconciled with runtime tree and device evidence before entering the central priority register as confirmed defects.

## 8. Scope boundaries

This audit authorizes no change to:
- modal sizes, positions, spacing, z-index, overlay timing, backdrop behavior or visual design;
- screen structure, DOM order, accordion arrangement, default expanded state or navigation;
- close workflow, request timing, data persistence or mutation semantics;
- permissions, role visibility or available actions.

Do not add new modals, accordions, menus, focus surfaces or keyboard interactions as an audit side effect. Any remediation requires a separately scoped proposal and explicit approval.

## 9. Current status

Source-level dialog/disclosure/focus audit recorded. E4 browser keyboard/accessibility-tree checks and E5 Telegram Android WebView/TalkBack runs **not executed**. No runtime defect is declared confirmed. Visual implementation gate remains **BLOCKED**.
