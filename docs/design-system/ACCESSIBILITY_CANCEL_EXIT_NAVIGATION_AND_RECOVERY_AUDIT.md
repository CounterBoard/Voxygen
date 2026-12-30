# Accessibility and Data Lifecycle Audit: Cancel, Exit, Navigation and Recovery

**Дата:** 30 декабря 2026 года  
**Статус:** bounded source-level audit. Browser failure/recovery tests and Telegram Android WebView verification have not been executed.  
**Scope:** user cancellation, modal dismissal, screen navigation, component unmount, in-flight requests, draft lifetime, background/foreground transitions, upload recovery and explicit confirmation for destructive actions.

## 1. Reviewed source snapshot

| Source | Blob SHA | Reviewed behavior |
|---|---|---|
| `src/App.jsx` | `f92deec09c14ed274e9ee5a40a0e9fe1151bc32d` | Modal lifecycle, add-territory flow, profile settings debounce/save queue, donation and residents overlays, animated close |
| `src/features/events/Events.jsx` | `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1` | Event creation session state, edit/cancel, delete confirmation, event-list request abort |
| `src/features/profile/useTelegramProfile.js` | `37f3b617f9d06e543ca84b2136443e5403fa1771` | Profile request cancellation, identity change, timeout and visibility refresh |
| `src/features/territories/useTerritories.js` | `c220f1ad0d90a566786b59523e65d1ce54e50724` | Territory loading lifecycle and request completion |
| `src/features/territory-management/CityManagementProfile.jsx` | `ce2443809a7b65c9d2cfda93d5d54ca7818ccd74` | Local edit state, recruitment editor, resident invite, async mutations and local optimistic rollback |
| `src/features/territory-details/TerritoryDetail.jsx` | `a73dea49a2dc10478deea45ba3aa0e4bcf29f9ec` | Territory detail and overlay state |
| `src/features/territory-details/TerritoryFeedbackPanel.jsx` | `44af7e01cd6c2c34614c5dcb49a6e363f67ff032` | Comment/reply draft clearing and edit state |
| `src/features/world-map/MapUploadPanel.jsx` | `87a19be9758f7ee2e95be80449f6919d2bc39f77` | XHR upload, publication polling, localStorage resume marker and unmount generation invalidation |

This is a bounded source review, not a claim that every asynchronous operation in the repository has been exhaustively traced. A source-level cancellation signal or local state reset does not prove that the server-side operation was cancelled or rolled back.

## 2. Modal dismissal and unsaved state

### Shared modal lifecycle
- `useAnimatedClose` marks the modal as closing and calls `onClose` after a 175 ms timer (Lightbox uses 170 ms). Repeated close requests are ignored while the close animation is active.
- `SimpleModal` closes from backdrop click or the named close button. The reviewed implementation has no shared unsaved-change guard, draft persistence contract, or before-unload protection.
- `AddTerritoryModal` keeps name, owner and coordinates in component-local state. Dismissing it unmounts the form and loses the entered values.
- `ResidentsModal` receives the resident input from its parent, so its input lifetime is not equivalent to the local AddTerritoryModal state; test its parent state and close/reopen path separately.
- Nested settings, donation and other modal components own local state; closing/unmounting resets those values unless a parent explicitly retains them.

### Add-territory submission
The previously audited submit path closes the Add Territory modal before the asynchronous POST outcome is known. A failure is reported after the modal has already closed. This is a source-backed recovery concern: the user may have to re-enter the request. Confirm exact toast visibility and whether the parent retains any data at runtime.

### Profile settings — close flush
- Settings changes are queued with a 350 ms debounce and serialized through a promise queue.
- The explicit close handler calls `flushSave()` and immediately starts the animated close; it does not await the returned save promise.
- `flushSave` starts the queued request and catches failures by setting an error inside the modal. If the modal closes before the response, that error may no longer be visible to the user.
- The request is not cancelled merely because the modal unmounts. Verify that close flushes the latest pending state exactly once, that errors remain recoverable, and that no stale save overwrites newer values.

This is not evidence that the save is lost: the request can still complete after the modal disappears. The unresolved issue is the user's ability to observe and recover from an unsuccessful close-triggered save.

## 3. Screen navigation and draft lifetime

### Event creation
- Event creation form state is component-local and intentionally session-only.
- On mount, the form removes legacy `voxygen:event-create-draft:` localStorage keys; current event drafts are not persisted by that flow.
- Navigating away/remounting the Events screen therefore discards the in-progress creation form. This appears intentional in the source comment, but user expectation and E5 discoverability still need confirmation.
- The creation request uses an account-generation-scoped idempotency key and retains it after an uncertain failure. Do not clear or regenerate it on retry unless the draft is edited or account generation changes, per the existing contract.
- The event editor's explicit Cancel clears edit state and the selected file. This is an intentional discard path; verify that Cancel is not accidentally triggered by backdrop/navigation and that the user understands the loss.
- Event deletion uses `window.confirm`; confirm cancel leaves the event and editor unchanged.

### Territory management
- Name, additional information, recruitment description, resident identifier and other editor values are held in component state.
- Recruitment description is synchronized from territory props by an effect. A territory refresh can replace a local unsaved description; test whether refresh can race with editing and whether this is expected.
- Closing the territory detail/switching selected territory unmounts local management state. No general cross-screen draft persistence was established in this bounded review.
- Resident add/invite and other mutation helpers catch failures internally. As identified in the forms audit, the resident identifier can be cleared after a failed helper call that resolves normally.

### Comments and replies
- New comment draft is cleared after the POST succeeds; on POST failure it remains.
- Comment edit draft is cleared only after successful update and refresh.
- Reply composer clears its local input immediately after invoking the parent callback, while the parent async reply handler can fail and only show a toast. The text may therefore be lost on failure.
- Reply edit draft is cleared after a successful PATCH; failed edits retain it.
- E4 must test the actual mounted component state after success, failure, route change and remount.

## 4. In-flight requests, abort and background behavior

### Explicitly cancellable requests
- Event list loading uses `AbortController`; a new load aborts the previous request, and the visibility/interval effect aborts its current request during cleanup.
- Profile loading uses `AbortController` for account identity changes and a 15-second timeout. Request versioning prevents stale responses from overwriting the current profile.
- These are positive patterns, but they cover specific read requests, not every mutation or upload.

### Upload and mutation paths
- Map upload uses `XMLHttpRequest` with a 10-minute timeout and handles network error, timeout and abort messages. The XHR is local to the Promise; the reviewed component does not retain an XHR reference for an explicit cancel action or abort it during unmount.
- Map publication polling uses a generation counter. Effect cleanup increments the generation so the polling loop stops at its next generation check. An already in-flight manifest fetch is not aborted by that counter.
- The map publication marker is persisted in localStorage after the upload returns a map version. On a later mount the publication poll resumes. The marker is removed only after the published preview is validated.
- An upload that is still in flight before a map version is returned has no equivalent durable resume marker. Navigating away may leave the XHR running while the component is gone; verify runtime behavior and whether its completion is surfaced.
- Other mutation requests reviewed here generally do not use AbortController. Unmounting a component does not prove the server stopped processing a POST/PATCH/DELETE.
- Do not interpret client abort as server rollback. For writes, use authoritative read-after-write/reconciliation or idempotency where the existing API contract supports it.

## 5. Candidate findings

| ID | Priority | Source evidence | Runtime status |
|---|---|---|---|
| A11Y-EXIT-01 | P1 | Add-territory modal closes before POST result; failed request is reported after dismissal | Failure/re-entry journey pending |
| A11Y-EXIT-02 | P1 | Profile settings close starts flush but does not await save completion; error is stored inside closing modal | Slow/failing save and close race pending |
| A11Y-EXIT-03 | P1 | Reply composer clears local text before parent async reply completes | Failure/draft-retention test pending |
| A11Y-EXIT-04 | P1 | Map upload XHR is not retained for component-unmount cancellation; publication polling only invalidates future loop iterations | Unmount/in-flight transport test pending |
| A11Y-EXIT-05 | P2 | Event creation draft is session-only and is discarded on screen unmount | Intent confirmation and navigation test pending |
| A11Y-EXIT-06 | P2 | Event editor Cancel explicitly discards form and selected file | Cancel confirmation/behavior test pending |
| A11Y-EXIT-07 | P2 | Recruitment description sync effect can replace local draft when territory props refresh | Refresh-during-edit race pending |
| A11Y-EXIT-08 | P2 | Simple modal close/backdrop has no shared unsaved-change guard or draft recovery contract | Overlay and user-expectation test pending |
| A11Y-EXIT-09 | P2 | Map publication marker resumes post-upload processing, but pre-version upload has no durable resume marker | Background/termination matrix pending |
| A11Y-EXIT-10 | P2 | Client-side abort/generation invalidation does not establish server-side cancellation or rollback | Server reconciliation test pending |

These priorities identify verification order, not confirmed user-facing defects. No P0 is assigned from source inspection alone.

## 6. E4 deterministic browser matrix

Run only after QA-1 through QA-5 isolation gates are satisfied. Use synthetic data, deterministic clocks and controlled responses.

1. Open each modal, enter values, close via close button, backdrop, Escape (where applicable) and navigation; record which state resets and which state is retained.
2. Add territory: submit with success, validation error, HTTP error and lost response; verify modal visibility, toast, re-entry and duplicate prevention.
3. Profile settings: make several changes inside the debounce window, close immediately, delay response, return success/failure; prove the latest state is sent once and the result is visible/recoverable.
4. Event creation: navigate away/remount, background the app, reload and change account generation; verify intentional session-only draft policy and idempotent retry.
5. Event edit: modify text and image, Cancel; delete confirmation cancel; save failure; refresh while editing.
6. Recruitment editor: modify text then refresh territory props; record whether draft changes; navigate away and return.
7. Comment/reply: simulate POST failure, timeout and success; verify new comment, reply composer and edit draft behavior.
8. Map upload: unmount during file dimension decode, XHR transfer and publication polling separately; simulate abort, network loss, timeout and server commit with lost response.
9. Reopen after publication marker exists; verify the exact version resumes, stale marker behavior, marker removal only after validated publication and no duplicate upload.
10. Background/foreground at each operation stage; record request count, completion state, notices and server fixture.
11. For all writes, distinguish client transport cancellation from server commit. Verify authoritative state before allowing a retry.
12. Confirm no request, modal close, draft reset or navigation occurs twice from repeated activation.

## 7. E5 Telegram Android WebView matrix

Record Android, Telegram, Android System WebView and TalkBack versions. Test:
- close/backdrop and navigation while a keyboard is open;
- add-territory failure after the modal closes, and ability to recover the entered values;
- profile settings close during debounce, slow save, failed save and app backgrounding;
- event creation draft after screen switch, Telegram minimize/restore and WebView reload;
- event edit Cancel and destructive confirmation with TalkBack;
- reply send failure and whether typed text can be recovered;
- map upload while switching tabs, minimizing Telegram, losing network and terminating/reopening the WebView;
- publication resume after relaunch and status announcements;
- duplicate submission prevention after an uncertain response.

Capture screen recordings, TalkBack transcripts, accessibility-tree snapshots, network timeline, request IDs, localStorage marker state and final synthetic server state.

## 8. Scope and implementation boundary

This audit authorizes no change to modal behavior, close timing, confirmation prompts, draft persistence, request cancellation, API contracts, idempotency, upload protocol, navigation, field order, layout, element geometry, roles, permissions or business behavior.

Any remediation requires a separate proposal specifying the exact lifecycle, whether an operation is read or write, server commit ambiguity, idempotency/reconciliation strategy, draft retention policy, user-visible recovery, Android/TalkBack effect, layout impact and regression plan, followed by explicit approval.

## 9. Current status

The listed cancellation, navigation, draft and asynchronous paths have been reviewed at source level. E4 deterministic lifecycle/failure tests and E5 Telegram Android WebView/TalkBack tests remain **NOT EXECUTED**. Visual implementation remains **BLOCKED**.
