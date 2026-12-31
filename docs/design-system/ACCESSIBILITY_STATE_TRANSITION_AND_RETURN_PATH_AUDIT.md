# Accessibility State-Transition and Return-Path Audit

**Дата:** 30 декабря 2026 года  
**Статус:** bounded source audit; runtime transition and focus evidence pending.  
**Scope:** screen navigation, territory drill-in/back, Events → territory → Events, overlays, async submit/save, visibility refresh and list replacement.

## 1. Reviewed source snapshot

| File | Blob SHA | Review focus |
|---|---|---|
| `src/App.jsx` | `f92deec09c14ed274e9ee5a40a0e9fe1151bc32d` | root screen state, selected territory, returnToEvents, modal state, Telegram lifecycle, territory submit, toast and refresh |
| `src/features/events/Events.jsx` | `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1` | event expand/edit/reminder, event-to-territory action, timezone readiness and save/delete feedback |
| `src/features/settings/GlobalSettingsPanel.jsx` | `d2cafe39ffaf465a4d4739887a2696b7d2b644c1` | global settings overlay, async save/error/success, disclosure |
| `src/features/territory-details/TerritoryDetail.jsx` | `a73dea49a2dc10478deea45ba3aa0e4bcf29f9ec` | territory detail actions and child modal entry points |
| `src/features/territory-management/CityManagementProfile.jsx` | `ce2443809a7b65c9d2cfda93d5d54ca7818ccd74` | management actions and stateful resident/role controls |

This is a source-level trace, not proof of actual focus behavior, announcement, persistence or runtime outcome.

## 2. Root navigation and screen transitions

The root `navigate(key)` changes the screen, clears `returnToEvents`, clears `selectedId`, and resets the main tab to map when navigating to cities. `changeMainTab(tab)` also selects cities, changes tab and clears selected territory. The content wrapper is keyed by `screen` and selected territory ID, so a transition remounts the screen subtree.

### Required E4/E5 cases

- Move through every bottom navigation destination with TalkBack swipe navigation and keyboard Tab/Shift+Tab; record accessible name, selected/current state and focus order.
- Activate each destination and determine where focus lands after the keyed screen subtree remounts.
- Return to a previous screen and verify scroll position, expanded cards, selected filters and focus. Do not assume state restoration: record observed behavior.
- Confirm active bottom-navigation destination is announced consistently and does not rely on color alone.
- Confirm navigation does not leave focus on a detached element or reset the screen reader to the document start unexpectedly.

No history stack or browser back-state restoration is established by the reviewed root navigation functions. Do not add a new history model as an implicit accessibility fix.

## 3. Territory list/map → territory detail → back

Selecting a territory sets `selectedId`; the keyed screen wrapper changes from the list/map state to the detail state. The detail's back callback clears the selection. If `returnToEvents` is set, it additionally returns to Events and clears that flag.

### Required E4/E5 cases

- Open a territory from the map using a marker and from the list/rating/recruitment card. Record the source control's accessible name and the detail screen's initial focus.
- Navigate the full detail screen in TalkBack order, including ratings, feedback, screenshots, residents, treasury and management actions according to role.
- Activate Back and record focus destination, scroll position and preserved tab/filter state.
- Test opening and closing every detail-level modal (residents, donation, screenshot lightbox, appearance and other role-gated actions); verify focus entry, containment, close and return.
- Repeat with data loading, error and empty states.

Source review cannot establish whether focus is programmatically restored to the originating marker/card. That is a high-value E5 observation; no focus-restoration behavior is assumed or authorized.

## 4. Events → territory → Events return path

The event screen's territory action sets `returnToEvents=true`, switches to cities/map and sets the selected territory. The territory detail Back handler detects the flag and restores the Events screen.

### Required E4/E5 cases

- Open Events, expand an event, activate its territory link and verify the territory detail title/context is announced.
- Use Back and verify Events is restored, the return flag is cleared and the previously expanded event state is either restored or explicitly recorded as reset.
- Verify focus returns to the originating event's territory action or another meaningful location; record actual behavior.
- Repeat when the event list refreshes while the screen is backgrounded/foregrounded and when timezone settings are not ready.
- Confirm that screen-reader users can discover the return action without relying on visual map context.

The root currently passes the expanded event ID through state while switching to the detail view; whether the Events component preserves the expanded card after remount must be verified at runtime, not inferred from the prop alone.

## 5. Modal and overlay transitions

Reviewed root and feature overlays include SimpleModal, ResidentsModal, DonationModal, FAQ, Home Feature Button, profile settings and Global Settings. Some close on backdrop click and expose a close button. The prior semantic audit found that several overlay shells are generic containers without explicit dialog role/modal relationship.

### Required E4/E5 cases

For every overlay and nested-overlay path:
- capture accessibility tree before open, immediately after open, while interacting and after close;
- record dialog announcement, heading relationship, initial focus and whether background content remains reachable;
- test close button, backdrop click where supported, Escape where supported and Android Back;
- record focus return target and whether the triggering control still exists;
- test nested sequence (e.g. territory detail → residents or donation; profile → settings → global settings where permitted) for z-order, focus and scroll-lock cleanup;
- verify body scroll and underlying screen scroll state after close.

Do not assume generic containers are announced as dialogs. Do not add focus traps, Escape handlers, role=dialog, aria-modal or scroll restoration without a separately approved implementation scope.

## 6. Asynchronous operations and transient feedback

### Territory submission

The root closes Add Territory modal before beginning the POST. On success it shows a toast; on error it also shows a toast. The form state is therefore not visibly retained in that modal after submission begins.

E5 must verify that the submission outcome is announced, that the user can discover whether the request was submitted or failed, and where focus lands after the modal unmounts. Record retry path and whether re-entering the form requires re-entry of values. This is a source-backed transition fact, not a proposal to change submission semantics.

### Global settings

The Global Settings overlay exposes loading/error/success regions in its reviewed source. Test save/apply/clear, disabled states, expiration and close while an operation is pending. Verify whether status is announced and focus remains meaningful after list refresh or overlay close.

### Events

Test create/edit/delete/reminder flows, file picker return, validation, timezone-not-ready state and async list refresh. Record focus after create/edit form unmount and after an event row is deleted. Do not alter event lifecycle or notification behavior.

### Profile and identity refresh

Test initial profile load, retry, nickname claim, Telegram visibility return and account identity change. Verify that focus does not jump unexpectedly and that stale-account content is not left exposed during identity reset. Do not change identity-generation semantics.

## 7. Visibility, polling and stale-state transitions

The root reloads territories when the app is visible and the cities list is active with no selected territory; a 60-second interval also refreshes this list. Events/profile/settings have their own visibility-aware refresh behavior documented in QA-6 §18.

E5/E4 must:
- switch Telegram app away and back while on each core screen;
- record duplicate refreshes, loading announcements and list replacement;
- verify focused row/control when refreshed data changes or removes that item;
- verify no focus loss or stale action against a replaced record;
- test errors with last-known data retained and retry action;
- pin fake time and visibility transitions in browser automation.

## 8. Transition matrix and evidence record

| Journey | Entry | Transition | Return/exit | Evidence |
|---|---|---|---|---|
| Main navigation | Bottom nav | Keyed screen remount | Another nav destination | E4 tree + E5 focus/order |
| Territory drill-in | Map/list/recruitment card | Detail screen | Detail Back | E4 focus + scroll; E5 TalkBack |
| Events cross-link | Event territory action | Cities/map + selected territory | Back to Events | E4 state + E5 expanded item/focus |
| Detail modal | Detail action | Overlay mount | Close/backdrop/Back | Dialog tree, focus and scroll |
| Profile settings | Profile settings button | Settings overlay | Save/close | Status announcement, focus return |
| Global settings | Main inspector action | Global overlay | Apply/clear/close | Async feedback, role fixture |
| Territory request | Add button | Modal closes, POST starts | Toast success/error | Outcome announcement and retry |
| Events mutation | Create/edit/delete/reminder | Async update and list replacement | Cancel/back/return | Focus after mutation |
| Background refresh | App visibility changes | Data reload | Current screen remains | Focus stability, duplicate requests |

For each row, attach: exact device/runtime versions, role fixture, screen-reader version/settings, source commit, accessible tree, focused element before/after, scroll offset, announcement transcript, expected/actual result and reproduction steps.

## 9. Priority and project constraints

- Root navigation, territory detail return and Events cross-link are **P1 verification journeys** because they connect core app areas and can lose focus/context on remount.
- Modal lifecycle, async submit outcomes and focus after list replacement are **P1 verification journeys** for destructive/financial/role-sensitive tasks.
- Scroll/expanded-state restoration is recorded as observed behavior; any desired change is a separate proposal, not an implicit acceptance criterion.
- This audit changes no code, CSS, API, Worker, DB, dependencies, permissions, role visibility, financial behavior, route semantics or workflows.
- Preserve the existing screen structure, element order, placement, geometry, modes and behavior. Any remediation requires a separately reviewed scope and explicit approval.

## 10. Current status

Source transition trace: recorded. Runtime focus, TalkBack announcement, scroll restoration and visibility-refresh behavior: **not yet tested**. E3/E4/E5 and visual implementation gates remain BLOCKED.
