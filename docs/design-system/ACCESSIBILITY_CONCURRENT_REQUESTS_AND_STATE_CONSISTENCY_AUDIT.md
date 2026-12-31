# Accessibility and State Consistency Audit: Concurrent Requests, Refreshes and Optimistic Updates

**Дата:** 30 декабря 2026 года  
**Статус:** bounded source-level audit. Deterministic concurrency, delayed-response and Telegram Android WebView tests have not been executed.  
**Scope:** stale response protection, request generations, overlapping reads, shared loading/error state, optimistic mutation ordering, rollback/reconciliation, partial/degraded payloads and identity/scope changes.

## 1. Reviewed source snapshot

| Source | Blob SHA | Reviewed behavior |
|---|---|---|
| `src/features/territories/useTerritories.js` | `c220f1ad0d90a566786b59523e65d1ce54e50724` | Single-flight summary refresh, queued refresh, identity generation, degraded-area preservation |
| `src/features/profile/useTelegramProfile.js` | `37f3b617f9d06e543ca84b2136443e5403fa1771` | Request versions, AbortController, identity and visibility refresh |
| `src/features/settings/useUserSettings.js` | `09965698f7dc2a0429faf826520b6d158c034ff7` | Settings request version, abort on replacement/hidden, 15-second polling and expiry refresh |
| `src/features/events/Events.jsx` | `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1` | Event list request version/abort, local reminder updates, background refresh |
| `src/features/world-map/useWorldMap.js` | `b9f604787d65c9a5eb09b1d57dedaf8be6b081da` | Map load generation and asynchronous image decode |
| `src/features/customization/CustomizationScreen.jsx` | `4b3b37c6f603090e5f86dc4ed9cebe08da2755bf` | Independent full/balance versions, shared loading/error state, optimistic reordering |
| `src/features/territory-details/TerritoryDetail.jsx` | `a73dea49a2dc10478deea45ba3aa0e4bcf29f9ec` | Per-territory detail payload cache and cancelled effect |
| `src/features/territory-management/CityManagementProfile.jsx` | `ce2443809a7b65c9d2cfda93d5d54ca7818ccd74` | Serialized marker/award mutation queues and optimistic inventory state |
| `src/features/territory-details/TerritoryFeedbackPanel.jsx` | `44af7e01cd6c2c34614c5dcb49a6e363f67ff032` | Optimistic review/reply state and follow-up refresh |

The source hashes above are the reviewed main-branch snapshot identifiers already captured during this audit. Findings below are bounded to these modules and do not claim a repository-wide concurrency proof.

## 2. Positive concurrency controls

### Territories
- Summary loads are single-flight. A refresh arriving while a request is active sets a queued-refresh flag instead of starting another overlapping request.
- Telegram identity reset increments a generation. A response started for the prior identity is ignored before it updates visible state.
- The previous territory payload is preserved selectively for explicitly degraded areas, rather than replacing those values with incomplete data.
- A queued refresh is launched after the in-flight request settles.
- The current request is not physically aborted on identity reset; generation checks provide logical stale-response protection.

### Profile
- Each refresh increments a request version and aborts the previous request.
- Responses and failures from obsolete versions are ignored.
- A 15-second timeout aborts a stuck read.
- Visibility refresh and periodic refresh share the same versioned path.

### User settings
- Each load has a request version and AbortController.
- Starting a new load aborts the prior one; hiding the document cancels the active request and invalidates its version.
- Expiry refresh is scheduled from server-provided expiry timestamps.
- Cleanup invalidates and aborts requests, clears timers and removes the visibility listener.

### Events
- Event-list reads increment a version, abort the prior read and ignore stale results.
- Hidden state and component cleanup invalidate the current version and abort the read.
- Reminder writes update the event row locally only after a successful response.
- Reminder form values are merged into existing local draft state when the event list refreshes.

### World map
- Each map load has a generation guard; only the current generation can clear loading state.
- The map image is decoded before being committed as the loaded image.
- A generation invalidation prevents an older decode/fetch from committing state after a newer map input is applied.

### Territory-management mutations
- Marker and award writes are serialized through promise queues.
- Optimistic inventory updates are applied immediately, pending writes are counted, and errors are collected.
- Once the queue drains, the component reloads authoritative state and surfaces the last collected error.
- This is a useful reconciliation pattern; it still needs deterministic tests for rapid toggles, partial failures and territory changes while writes are pending.

## 3. Source-level consistency risks

### A. Customization: independent read versions share one loading/error state
The catalog has separate version counters for full data and lite balance reads, but both functions set the same `accountLoading` and `error` state.

Possible interleaving:
1. Full catalog read starts and sets loading true.
2. Currency-change event starts a lite balance read.
3. The full read finishes first and sets loading false while the balance read remains pending.
4. Either read can clear the shared error when it starts; a failure from one read can remain visible after the other read succeeds.

Each response is scoped to the requested account and its own version, so stale data from an old account scope is guarded. The shared status state is not independently versioned across the two read classes.

**Disposition:** candidate for E4 overlap testing; do not infer a visible defect without a delayed-response reproduction.

### B. Customization: optimistic reorder requests are not serialized
Item and tag reorder handlers update local state immediately and send independent POST requests. The reviewed handlers do not expose a common mutation queue, request sequence, or disabled/busy guard for repeated reorder operations.

Rapid consecutive reorder actions can therefore reach the server concurrently. If the server processes them in a different order from the user's gestures, the final persisted order may differ from the last locally displayed order until a later full reload reconciles it.

On failure, the handler calls `loadFull()`, which is a recovery path, but overlapping reorder responses and refreshes still need ordering tests.

**Disposition:** candidate for concurrent reorder and response-reordering tests. Preserve current interaction and ordering contract pending evidence.

### C. Territory detail cache ref can be written by a cancelled request
The detail effect sets a local `cancelled` flag on cleanup and guards `setT`, error and loading state updates. However, after a successful response it assigns `detailPayloadRef.current = { territoryId, payload }` before checking `cancelled`.

If the user switches territory while an older detail request is in flight, that obsolete request can still replace the shared ref cache even though its React state update is suppressed. The ref is keyed by territory ID and the next territory switch resets it, but the ordering and revisit path need a focused reproduction.

**Disposition:** source-backed stale-cache candidate. E4 must delay territory A, switch to B, resolve B then A, and revisit A/B while inspecting both rendered state and ref-derived payload effects.

### D. Territory summary generation invalidates data, not transport
Identity reset increments the generation and prevents the old response from mutating state. The original request is not aborted; the single-flight guard queues the new identity's request until the old one settles. This protects state ownership but may delay the new identity's first load behind a slow old request.

**Disposition:** test identity switch during a slow request, including timeout/network-never-resolves behavior. Do not equate generation invalidation with transport cancellation.

### E. Feedback writes and follow-up reads can overlap
Comment creation updates local state after successful POST, then performs a no-store GET and may replace the reviews list with the returned snapshot. Comment/reply edits similarly apply local values and may then refresh the full comment list.

The reviewed handlers do not attach a shared generation to the follow-up GET. If two writes or refreshes overlap, a slower older read can potentially replace a newer local result. Verify server consistency and ordering before treating this as a defect.

**Disposition:** deterministic concurrent comment/reply mutation and read-after-write tests.

### F. Optimistic inventory queues need identity/territory-boundary verification
Marker/award queues are sequential and reload authoritative inventory after pending writes drain. Verify that pending queue work cannot update the wrong selected territory after navigation or a territory/account change, and that failures across a sequence reconcile to server truth without leaving optimistic state behind.

**Disposition:** E4 territory-switch, rapid-toggle and partial-failure matrix.

## 4. Candidate findings

| ID | Priority | Source evidence | Runtime status |
|---|---|---|---|
| A11Y-STATE-01 | P1 | Customization full/balance requests use independent versions but share loading/error state | Overlap reproduction pending |
| A11Y-STATE-02 | P1 | Catalog/tag optimistic reorder requests have no shared serialization/version guard in reviewed handlers | Out-of-order server response test pending |
| A11Y-STATE-03 | P1 | Cancelled TerritoryDetail request writes shared detail ref before checking cancellation flag | Delayed A→B→A response test pending |
| A11Y-STATE-04 | P1 | Territory identity reset logically invalidates but does not abort old summary request; new request waits behind single-flight guard | Slow identity-switch test pending |
| A11Y-STATE-05 | P1 | Feedback follow-up reads can replace locally updated reviews without a shared read/write generation | Concurrent comment/reply test pending |
| A11Y-STATE-06 | P2 | Inventory queues reconcile after drain, but selected-territory change during pending queue needs proof | Territory-switch/partial-failure test pending |
| A11Y-STATE-07 | P2 | Map generation guards state commit but do not physically cancel image decode/network fetch | Unmount/new-map overlap test pending |
| A11Y-STATE-08 | P2 | Degraded-area preservation in territory summary must be tested across repeated partial and complete responses | Partial→partial→complete matrix pending |

P1/P2 are audit priorities, not confirmed production defects. No P0 is assigned from source inspection alone.

## 5. E4 deterministic browser matrix

Use isolated synthetic data, deterministic clocks, request barriers and controllable response order. Record request start/finish, account/territory scope, generation/version, rendered data, loading/error state and final server fixture.

1. Customization: start full catalog read, then lite balance read; resolve in both orders; independently fail either request; verify loading and error state.
2. Customization scope: switch personal→treasury→personal while full and lite requests are delayed; resolve old scopes last; verify no cross-account data or stale status.
3. Reorder: trigger multiple item and tag moves quickly; resolve server responses in reverse order; verify final server order, displayed order and post-failure reconciliation.
4. Territory detail: delay territory A, switch to B, resolve B then A; switch back to A; verify cached payload and rendered content.
5. Identity reset: hold old-account summary request, change Telegram identity, resolve old request late; test both normal completion and never-resolving/timeout transport.
6. Feedback: create/edit/reply to two comments with interleaved POST and follow-up GET responses; prove old snapshots cannot overwrite newer committed state.
7. Inventory: rapidly equip/unequip multiple awards and markers; fail one middle write; change territory while queue is pending; verify final server and UI inventory match.
8. Map: start load/decode, replace map input or unmount, then resolve old work; verify no obsolete image/error/loading state commits.
9. Degraded summary: full→degraded subset→different degraded subset→complete; verify preserved fields are limited to the intended areas and are eventually replaced by complete data.
10. Background/foreground and repeated refresh: trigger visibility refresh during interval refresh and verify one coherent result without stale loading indicators.
11. For every write, simulate server commit followed by lost response and inspect authoritative state before retry.
12. Run under the local-only QA architecture; no production API, D1, Telegram transport or real accounts.

## 6. E5 Telegram Android WebView matrix

Record Android, Telegram, Android System WebView and TalkBack versions. Test:
- rapid account/scope and territory switching during slow reads;
- background/foreground while full and lite reads overlap;
- repeated reorder gestures with delayed network and TalkBack announcements;
- concurrent comment/reply submissions and stale list refresh;
- rapid award/marker changes while navigating between territories;
- network loss after server commit and recovery after app resume;
- loading/error announcement correctness when two requests finish in different orders;
- final displayed state against the authoritative synthetic fixture.

Capture screen recordings, TalkBack transcripts, request timeline, response ordering, account/territory scope and final server fixture.

## 7. Scope and implementation boundary

This audit authorizes no change to request scheduling, abort behavior, cache semantics, loading/error UI, optimistic updates, mutation queues, API contracts, server ordering, persistence, retry/idempotency, screen layout, geometry, role/permission behavior or business logic.

Any remediation requires a separate proposal with exact source evidence, reproducible interleaving, authoritative server outcome, intended conflict policy, account/territory ownership boundary, UI recovery behavior, E4/E5 regression plan and explicit approval.

## 8. Current status

The listed concurrency and state-consistency paths have been reviewed at source level. E4 deterministic interleaving tests and E5 Telegram Android WebView/TalkBack tests remain **NOT EXECUTED**. Visual implementation remains **BLOCKED**.
