# Accessibility Findings & Priority Register

**Дата:** 30 декабря 2026 года  
**Статус:** source-level triage; runtime accessibility verification pending.  
**Источники:** QA-6 §§21–22; QA-7 §§8.26–8.27; Core Screen 01–05 contracts and source audits.

> This register prioritizes verified source-level risks for the next QA pass. It is not a WCAG conformance statement, does not claim that every risk reproduces in Telegram Android WebView, and does not authorize implementation. Priorities are provisional until E3/E4/E5 evidence exists.

## 1. Priority model

| Priority | Meaning | Gate |
|---|---|---|
| P0 — release blocker | An essential task is demonstrably impossible or a serious access barrier is confirmed in runtime and has no reasonable workaround. | Requires reproducible E4/E5 evidence; none is currently confirmed by this source audit. |
| P1 — high | A core navigation, financial, administrative, rating, review or territory-management task may be difficult or unavailable to a screen-reader/keyboard user; a control has materially undersized hit geometry; or the accessible name/state is uncertain for a consequential action. | Must be tested and resolved or explicitly accepted with evidence before visual implementation is considered ready. |
| P2 — medium | Meaningful content, state feedback, motion preference, image alternatives or secondary interactions may be inconsistently exposed. | Verify during E4/E5; document a bounded remediation if the gap is confirmed. |
| P3 — follow-up | Lower-impact consistency or discoverability issue without a currently evidenced core-task barrier. | Track after P1/P2 triage; do not silently bundle into visual styling. |

P0 is intentionally empty: source inspection alone cannot establish that an essential task is impossible in the actual accessibility tree or target WebView.

## 2. P1 — first verification wave

| ID | Area | Source-backed risk | Required evidence |
|---|---|---|---|
| A11Y-01 | World map | Marker button is 12 × 14 CSS px; effective hit area may be too small, especially with dense markers. | E4 computed target bounds/overlap at all viewport profiles; E5 TalkBack focus and touch acquisition. Preserve visible pin geometry. |
| A11Y-02 | Date/time wheel | Custom listbox exposes listbox/option semantics and active descendant, but reviewed source has no keyboard handler for moving the active option. | E4 accessibility tree; E5 arrows, Home/End, focus retention, selected-value announcement and TalkBack exploration. |
| A11Y-03 | Dialogs and overlays | Reviewed modal shells are generic containers; dialog role, modal state, heading relationship and focus lifecycle are not established by source. | E4 tree and E5 announcement, initial focus, focus containment/return, Escape/Android Back and close behavior. |
| A11Y-04 | Finance | Deposit/donation amount fields rely on placeholders; relevant error containers are not consistently live regions. | E4 accessible names/relationships; E5 invalid, insufficient-balance, network failure and success announcements. Preserve idempotency/retry behavior. |
| A11Y-05 | User/inspector administration | Some fields rely on placeholders; icon-only edit/delete/remove actions lack explicit contextual names in inspected markup. | E4 names and relationships; E5 identify target user/inspector, pending/disabled state, confirmation and focus after list refresh. |
| A11Y-06 | Reviews/replies | Review composer relies on placeholder; send action and several edit/delete controls rely on title or lack explicit names; some controls are 28 × 28 px. | E4 names and target bounds; E5 create/edit/delete review and reply, including target context and feedback. |
| A11Y-07 | Territory management | Resident field uses placeholder; repeated remove buttons have generic names; territory-name edit icon and additional-info field need name verification. | E4 tree; E5 add/promote/demote/remove a named resident or manager, edit name/info and verify focus. |
| A11Y-08 | Color selection | ColorDot has accessible name but selected state is not exposed with aria-pressed in the reviewed component; visible control is 26 × 26 px. | E4 selected-state tree and effective hit area; E5 selected color announcement. Preserve visible dot size/placement. |
| A11Y-09 | Award/inventory management | Award-pack delete/expand controls are 32 × 32 px; issued-award delete is 34 × 34 px; sticker grid is nine columns and may produce small targets. | E4 target measurements at 320/360/390 CSS px; E5 discoverability, selection/expanded state and focus after catalog updates. |
| A11Y-10 | Event reminders | Numeric amount field has placeholder without explicit label; minutes/hours selector does not expose selected state in reviewed markup. | E4 accessible name/state; E5 announce amount and selected unit, keyboard operation and validation feedback. |

P1 does not mean every item is already a confirmed user-facing defect. It means the potential impact is high enough that the evidence must be collected before the implementation gate can pass.

## 3. P2 — second verification wave

| ID | Area | Source-backed risk | Required evidence |
|---|---|---|---|
| A11Y-11 | Screenshot gallery/lightbox | Repeated delete labels may not identify the target; enlarged image has generic alternative text and zoom state is not exposed as a named control/state. | E4 accessibility tree; E5 identify screenshot target and discover/announce zoom state. |
| A11Y-12 | Dynamic feedback | Several async mutations change button text or render plain error containers; announcement behavior is not uniform across components. | E5 verify loading/success/error announcements and avoid duplicate/noisy live regions. |
| A11Y-13 | Images and inventory content | Decorative versus meaningful image treatment varies; read-only inventory cards must remain content rather than being made artificially focusable. | E4 tree and E5 confirm useful names/alternatives without false action semantics. |
| A11Y-14 | Reduced motion | A narrow CSS reduced-motion rule exists for award inventory cards and badges; it does not establish app-wide motion reduction. | E4 computed animation styles with reduced motion on/off; record remaining motion. |
| A11Y-15 | Upload controls | Hidden file inputs and visible triggers need keyboard/TalkBack activation and status/error announcement verification. | E5 keyboard and TalkBack activation, picker return, upload progress/failure announcement. |

## 4. Positive patterns to preserve

- Native buttons are used for many actions; shared IconButton provides explicit aria-label and hides decorative icons from the tree.
- Main navigation has a labelled nav and aria-current for the active page.
- Disclosures and several selectors expose aria-expanded or aria-pressed; custom toggle exposes switch semantics and checked state.
- Shared fields support explicit labels, aria-invalid and aria-describedby when callers provide labels.
- Native range inputs are used for ratings and treasury values.
- Screenshot delete/close actions and the main-inspector add-resident action have 44 px source dimensions.
- Sticker selection and award-placement controls expose names and pressed state in inspected components.
- Several asynchronous states use role=status or role=alert.

Preserve these patterns. Do not add ARIA mechanically where native semantics already provide the correct behavior.

## 5. Evidence and closure protocol

For every register item, store:
1. exact source path and blob SHA;
2. source-level observation, clearly separated from runtime result;
3. browser accessibility-tree role/name/value/state and relationships;
4. computed geometry and effective hit area, including overlap/clipping;
5. E5 device, Android, Telegram, WebView and TalkBack versions;
6. exact reproduction steps, expected and actual announcement/interaction;
7. proposed minimal remediation and its effect on visible geometry, DOM order, focus, behavior and roles;
8. explicit disposition: fixed in a separately approved PR, accepted with evidence, or still blocked.

A source attribute or a passing desktop Chromium check is not sufficient to close an E5 item. No item is closed until its required evidence is attached.

## 6. Non-negotiable project constraints

- Preserve screen structure, element order, positions, visible geometry, existing modes, navigation, functionality, roles, permissions and business behavior.
- Do not move controls into new menus, add accordions, or redesign the screen to work around an accessibility test.
- Consider a transparent hit-area expansion only as a separately reviewed option; measure collisions and preserve visible pin/dot geometry.
- Any change to keyboard behavior, modal lifecycle, focus handling, ARIA semantics, hit areas or status announcements requires a bounded implementation proposal and explicit approval.
- Keep production code, CSS, API, Worker, database, dependencies and workflows unchanged during this documentation audit.

## 7. Current status

- Source audit: recorded in QA-6 §§21–22.
- Priority triage: this register.
- E3 runtime screenshots and E4 accessibility-tree/geometry evidence: pending.
- E5 Telegram Android WebView/TalkBack: pending.
- P0: none confirmed.
- Visual implementation gate: remains BLOCKED until isolation and baseline gates pass and accessibility risks are verified or explicitly dispositioned.


## Additional candidate findings — contrast and Android scaling

The source/token screening in [ACCESSIBILITY_CONTRAST_COLOR_AND_ANDROID_SCALING_AUDIT.md](./ACCESSIBILITY_CONTRAST_COLOR_AND_ANDROID_SCALING_AUDIT.md) adds candidates A11Y-COL-08…12, A11Y-SCALE-01…03 and A11Y-MOTION-01.

Key calculated Vox token pairs include white on primary purple 4.23:1, primary purple on base surfaces 3.75–4.31:1, subtle text on surfaces 2.97–3.42:1, and muted text on elevated surface 4.41:1. Warning aliases success/mint. These are opaque-token calculations only; confirm actual use, alpha compositing, component size/weight and non-color cues in E4 before promoting any candidate to confirmed defect.

Android system font/display scaling, 200%/400% zoom, 320 CSS-pixel reflow, forced/high contrast and full reduced-motion coverage remain untested. No remediation has been implemented or approved.


## Additional candidate findings — graphics and non-color state

The bounded review in [ACCESSIBILITY_GRAPHICS_MARKERS_AND_NONCOLOR_STATE_AUDIT.md](./ACCESSIBILITY_GRAPHICS_MARKERS_AND_NONCOLOR_STATE_AUDIT.md) adds A11Y-GFX-01…06.

Priority verification candidates:
- map marker 12 × 14 CSS-pixel bounds and transparent hit surface; sample marker contrast against real terrain and measure actual hit box;
- screenshot delete action 24 × 24 CSS px, icon-only and no explicit accessible name in reviewed JSX (overlaps existing screenshot-control finding);
- equipped inventory state uses mint border/background/glow without an explicit selected-state cue in reviewed InventoryGrid markup;
- award icon may announce generic emoji/“Награда” while adjacent row contains the specific award name;
- warning/success token alias and map-asset contrast require full use-site and grayscale review.

These are not confirmed runtime defects. Avoid duplicate canonical issues and do not alter map, screenshot, inventory or icon geometry without separately approved remediation.


## Additional candidate findings — responsive layout and overflow

The bounded audit in [ACCESSIBILITY_RESPONSIVE_LAYOUT_AND_OVERFLOW_AUDIT.md](./ACCESSIBILITY_RESPONSIVE_LAYOUT_AND_OVERFLOW_AUDIT.md) adds A11Y-RESP-01…10.

Priority verification includes fixed 120px treasury action on narrow widths, truncated territory contact, long profile/event/member metadata, fixed two-column customization cards with absolute admin action controls, intentional horizontal tag scroller, and modal reachability when Android keyboard/system scaling changes the visual viewport.

All findings require E4 rendered measurements and E5 device evidence. Intentional clipping/scrollers must not be conflated with page overflow. Do not alter the current layout or component geometry based on source-only evidence.


## Additional candidate findings — forms, validation and draft retention

The bounded source review in [ACCESSIBILITY_FORMS_VALIDATION_SUBMISSION_AND_DRAFT_RETENTION_AUDIT.md](./ACCESSIBILITY_FORMS_VALIDATION_SUBMISSION_AND_DRAFT_RETENTION_AUDIT.md) adds A11Y-FORM-01…10.

Priority verification:
- optional shared labels leave multiple placeholder-only controls without a persistent programmatic name;
- required state is often enforced in handlers/disabled buttons rather than exposed through native required semantics;
- form-level errors are not consistently associated with the invalid field;
- resident invite/add clears its draft after a helper that catches request errors internally;
- reply composer clears its local draft before parent async completion;
- event creation's account-generation-scoped idempotency key and replay behavior must survive lost-response retry;
- input max-length/normalization, numeric overflow, file picker recovery and focus/status announcements need boundary testing.

These remain source-level candidates. Confirm with accessibility-tree inspection and deterministic network-failure tests before classifying as defects. Do not change validation rules, accepted formats, draft semantics, payloads, idempotency, field order, layout or business behavior without separate approval.


## Additional candidate findings — cancel, exit, navigation and recovery

The bounded review in [ACCESSIBILITY_CANCEL_EXIT_NAVIGATION_AND_RECOVERY_AUDIT.md](./ACCESSIBILITY_CANCEL_EXIT_NAVIGATION_AND_RECOVERY_AUDIT.md) adds A11Y-EXIT-01…10.

Priority verification:
- Add Territory closes before its asynchronous submit result is known;
- profile settings close starts a queued save but does not await its result before dismissing the modal;
- reply composer clears text before parent async completion;
- map upload XHR is not retained for unmount cancellation, while publication polling uses generation invalidation rather than aborting an in-flight fetch;
- event creation is session-only; event edit Cancel discards local form/file state;
- recruitment prop synchronization, modal dismissal and publication resume need lifecycle tests.

Confirm these candidates with deterministic network, unmount, background/foreground and WebView-relaunch tests. Do not equate client abort with server rollback. Preserve existing draft policy, API/idempotency contracts, navigation, layout and business behavior pending explicit approval.


## Additional candidate findings — concurrent requests and state consistency

The bounded review in [ACCESSIBILITY_CONCURRENT_REQUESTS_AND_STATE_CONSISTENCY_AUDIT.md](./ACCESSIBILITY_CONCURRENT_REQUESTS_AND_STATE_CONSISTENCY_AUDIT.md) adds A11Y-STATE-01…08.

Priority verification:
- customization full catalog and lite balance reads have independent request versions but share loading/error state;
- optimistic item/tag reorder requests are not serialized in the reviewed handlers;
- a cancelled TerritoryDetail request can write the shared per-territory ref before its cancellation guard;
- territory identity reset logically invalidates but does not abort the old single-flight summary request;
- feedback follow-up reads can replace locally updated reviews without a shared read/write generation;
- serialized marker/award queues need territory-switch and partial-failure proof;
- map generation and degraded-area preservation need deterministic overlap tests.

Confirm each candidate with controlled response ordering and authoritative synthetic server state. Do not equate client abort with server rollback. Preserve existing request policy, cache, UI, APIs, mutation queues, permissions and business behavior until evidence and explicit approval.


## Additional candidate findings — financial writes and balance recovery

The bounded review in [ACCESSIBILITY_FINANCIAL_WRITES_IDEMPOTENCY_AND_BALANCE_RECOVERY_AUDIT.md](./ACCESSIBILITY_FINANCIAL_WRITES_IDEMPOTENCY_AND_BALANCE_RECOVERY_AUDIT.md) adds A11Y-FIN-01…06.

Priority verification:
- browser idempotency token can fall back to memory only if both localStorage and sessionStorage are unavailable; WebView restart would then lose it;
- visual purchase commits atomically but the UI relies on a subsequent catalog GET rather than applying the returned balance;
- post-commit banker/manager notices are best-effort and not part of an outbox/financial transaction;
- an existing `processing` financial operation is deliberately not replayed; a read-only operator triage pack exists;
- personal Telegram withdrawal uses webhook update ID and deletion lock rather than browser account-generation token;
- discount decrease operations cannot be blindly replayed because selected item IDs/prior values are not stored.

Existing tests cover important atomic/replay contracts, but mocks and SQLite emulation do not establish live Cloudflare concurrency. Verify all candidates against authoritative synthetic ledger/balance state. Do not alter accounting, operation IDs, retry rules, storage, notifications, recovery or business behavior without explicit approval.

## Additional candidate findings — gem economy and inventory ledger

The source-level movement map and policy questions are documented in [ACCESSIBILITY_GEM_ECONOMY_AND_INVENTORY_LEDGER_AUDIT.md](./ACCESSIBILITY_GEM_ECONOMY_AND_INVENTORY_LEDGER_AUDIT.md).

- **A11Y-ECON-01 — P1:** balance, banker, purchase-spend and inventory records are split across purpose-specific journals; there is no single reconciled account statement.
- **A11Y-ECON-02 — P1:** achievement `gems` progress sums territory-attributed visual purchase spend only; banker adjustments, transfers and withdrawals do not contribute, and unattributed personal purchases are omitted.
- **A11Y-ECON-03 — P1 / policy decision:** account cleanup deletes a user's `gem_spend_log` rows, which can reduce territory achievement progress; decide whether historical contribution should persist under the approved deletion policy.
- **A11Y-ECON-04 — P1:** Telegram withdrawal commits an internal debit and sends a best-effort banker notice, but the reviewed flow has no external payout settlement confirmation.
- **A11Y-ECON-05 — P2:** banker credit/debit changes one target balance per update; a separately issued debit and credit are not an atomic two-account transfer.
- **A11Y-ECON-06 — P2:** main-inspector inventory grants/removals and item deactivation do not move gems; the reviewed removal handlers do not issue refunds.
- **A11Y-ECON-07 — P2:** achievement inventory and award-history writes are separate statements; recheck repairs inventory, while notification delivery is best-effort.
- **A11Y-ECON-08 — P2:** customization-item deactivation removes territory inventory rows but leaves personal `user_items` ownership rows; confirm whether these are intentionally dormant for possible reactivation.

Verify with disposable D1 and synthetic actors. These are source-confirmed behaviors or policy questions, not runtime-confirmed defects. Do not alter the economy, retention rules, inventory, account deletion, UI or business behavior without explicit approval.

## Additional candidate findings — balance display and refresh consistency

The source-level display and request-lifecycle review is documented in [ACCESSIBILITY_BALANCE_DISPLAY_AND_CROSS_SCREEN_REFRESH_AUDIT.md](./ACCESSIBILITY_BALANCE_DISPLAY_AND_CROSS_SCREEN_REFRESH_AUDIT.md).

- **A11Y-BAL-01 — P1:** each `TreasuryCard` owns an independent read snapshot; a deposit updates only the initiating card, leaving sibling cards' shared personal balance stale.
- **A11Y-BAL-02 — P2:** first treasury-load failure leaves `data` null but renders both balances as zero, conflating unavailable with confirmed zero.
- **A11Y-BAL-03 — P2:** donation modal swallows initial balance-read failure, remains at an ellipsis without retry/error feedback, and still allows submit; server validation remains authoritative.
- **A11Y-BAL-04 — P2:** visual purchase returns the new balance, but the client ignores it and starts an unawaited catalog refresh; if that read fails, the committed purchase is obscured by a generic refresh error and old balance state remains.
- **A11Y-BAL-05 — P2:** `voxygen:currency-changed` is not a shared balance store; the only subscriber is in the conditionally mounted Visual screen, while treasury cards do not subscribe and profile cards are not synchronized.

A separate conditional request-ordering candidate is listed in the audit: full and lite reads use different generation refs, but no normal visible producer was found that dispatches the event while Visual is mounted. Test it if a shared refresh path is introduced. These are source-confirmed UI behaviors / candidates, not runtime-confirmed financial defects. No implementation or layout change is authorized.

## Additional candidate findings — visual purchase price, scope and recovery

The full source-level purchase lifecycle is documented in [ACCESSIBILITY_VISUAL_PURCHASE_PRICE_SCOPE_AND_RECOVERY_AUDIT.md](./ACCESSIBILITY_VISUAL_PURCHASE_PRICE_SCOPE_AND_RECOVERY_AUDIT.md).

- **A11Y-PUR-01 — P1:** switching personal / treasury scope changes the account label but retains the prior balance snapshot; a failed full read can leave the old account's amount visible under the newly selected account.
- **A11Y-PUR-02 — P1:** the catalog displays a cached price / discount, while the purchase POST sends only item ID and account scope. The server recalculates current price / discount; a price change or discount expiry after catalog load can therefore produce a different charge from the displayed amount, and the response does not return the charged price.
- **A11Y-PUR-03 — P2:** a committed purchase with a lost response is safe to retry because the ownership guard prevents a second debit, but the client shows a generic error and already-owned replay returns no current balance; recovery depends on a later catalog GET.
- **A11Y-PUR-04 — P2:** Buy has no per-item pending state; rapid taps can issue concurrent requests. Server atomic ownership guard should prevent duplicate debit, but UI convergence requires testing.

These are source-confirmed contract gaps / candidates, not runtime-confirmed double-charge defects. The current direct Buy action has no confirmation step; no confirmation modal is authorized by this audit. Preserve server-side price authority, D1 transaction semantics, account eligibility, layout and control positions until separately approved.

## Additional candidate findings — visual inventory and equipment lifecycle

The full lifecycle review is documented in [ACCESSIBILITY_VISUAL_INVENTORY_EQUIPMENT_AND_LIFECYCLE_AUDIT.md](./ACCESSIBILITY_VISUAL_INVENTORY_EQUIPMENT_AND_LIFECYCLE_AUDIT.md).

- **A11Y-INV-01 — P2:** the marker inventory picker has no explicit clear action. Clicking the active marker is a no-op; the API accepts null, but catalog initialization auto-selects the first eligible marker. Product policy must decide whether an empty marker is supported.
- **A11Y-INV-02 — P2:** territory inventory queries join personal ownership to catalog items without filtering \`active=1\`. After soft deletion, a member-owned inactive visual can remain visible as an available marker even though equip validation rejects it. Preserve personal \`user_items\`; correct only the available-equipment projection.
- **A11Y-INV-03 — P2:** marker selection is optimistic and serialized. A failed earlier queued request can leave an error message after a later selection succeeds and authoritative reload shows the later marker.

The ownership split itself is intentional: \`user_items\` belongs to the user; \`city_items\` belongs to the territory. Do not delete personal ownership on territory exit or transfer it to a new owner. These findings are source-confirmed behaviors / candidates, not runtime-confirmed defects. No layout or behavior change is authorized by this audit.

## 5. Achievement lifecycle — scope note

The achievement reward lifecycle is source-audited in [ACCESSIBILITY_ACHIEVEMENT_REWARD_RULES_AND_DELIVERY_AUDIT.md](./ACCESSIBILITY_ACHIEVEMENT_REWARD_RULES_AND_DELIVERY_AUDIT.md). The ability to purchase a visual that is also available as an achievement reward is intentional dual acquisition behavior. It is not an accessibility finding and is not assigned a priority.

The test and runtime gaps listed in that audit remain QA candidates; source-level uncertainty alone does not establish a user-facing defect or authorize a behavior change.
