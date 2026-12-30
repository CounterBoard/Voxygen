# Accessibility Audit: Dynamic Collections and Complex Controls

**Дата:** 30 декабря 2026 года  
**Статус:** source-level audit; browser/keyboard/TalkBack execution pending.  
**Scope:** world map and markers, date/time wheel, screenshot gallery, sticker/award selection, issued-award list, horizontal and dynamic collections.

## 1. Reviewed source snapshot

| Source | Blob SHA | Scope |
|---|---|---|
| `src/features/world-map/VoxMap.jsx` | `08db2f14e23cefd0fcf57054376cf0da919f5eb8` | pointer map, drag/pinch/wheel, marker buttons |
| `src/features/events/DateTimeFields.jsx` | `824297e7cea12f4bad1a7c752ca0fa6e8254ef8e` | custom date/time listbox wheel |
| `src/features/territory-details/TerritoryScreenshotsPanel.jsx` | `065fa4886750f018fd4595965f5c9800303e1acc` | horizontal screenshot gallery, delete/upload actions |
| `src/features/territory-awards/IssuedAwardsPanel.jsx` | `63c5f9004ef30a95ef79733474481dec94050511` | dynamic issued-award collection, loading/empty/error/delete |
| `src/features/territory-awards/MainInspectorAwardManager.jsx` | `86666c0bebf2f056f35e8b4f57264baed0b0e137` | expandable sticker packs, 9-column sticker selector, award form |
| `src/features/territory-awards/TelegramSticker.jsx` | `e4143e7388896ed5fbbc5b18cca9457db254accd` | image/TGS/WebM semantic wrapper and animation |

These SHAs identify the reviewed main-branch source snapshot. Re-fetch before any implementation because main may advance.

## 2. Component findings

### 2.1 World map and markers

**Source facts**
- The map viewport handles pointer down/move/up/cancel and wheel events, and uses `touchAction: none`; map navigation is pointer/touch/wheel driven.
- The underlying map image has alt text “Карта мира”; Deep Zoom tiles are decorative and hidden from accessibility tree.
- Territory markers are native `button` elements with `title` set to the stripped territory name. Their nested image has the same alt text.
- Marker dimensions are sourced from map geometry constants; prior audit records source geometry of approximately 12 × 14 CSS px.
- Marker buttons stop pointer-down propagation so selecting a marker does not begin a map drag.

**Risks to verify**
- The viewport itself has no explicit role/name or keyboard map navigation in the reviewed JSX. A keyboard-only user may not have an equivalent to drag/pinch/wheel for map exploration.
- Marker buttons have no explicit `aria-label`; accessible-name computation may use the image alt/title, but must be confirmed in WebView rather than assumed.
- Tiny visual marker geometry may make pointer selection difficult. Any transparent hit-area expansion must be evaluated separately and must not move neighboring elements or change map layout.

**E4/E5**
- Tab through markers in deterministic territory order; record computed accessible names and focus indicator.
- Confirm Enter/Space opens the same territory detail as pointer activation.
- Confirm map pan/zoom is not required to reach a territory that is also available in the list view.
- Test touch drag/pinch and marker tap separation, pointer cancellation, zoom and resize; see QA-6 §19.
- Do not invent a keyboard map interaction or add a new map toolbar without separate approval.

### 2.2 Date/time wheel

**Source facts**
- Each column is a focusable `role=listbox` with `aria-label`, `aria-activedescendant` and child `role=option` / `aria-selected`.
- Selection is synchronized from state to scroll position using requestAnimationFrame.
- Touch/pointer interaction and scroll snapping settle after 190ms; option click changes value.
- The reviewed component contains no `onKeyDown`/keyboard movement handler on the listbox or options.

**P1 verification risk**
- The listbox has ARIA semantics but source does not implement ArrowUp/ArrowDown, Home/End, PageUp/PageDown or a keyboard selection action. Native div/listbox does not acquire full keyboard behavior merely by receiving ARIA roles.
- `aria-activedescendant` points to the selected option; verify it always references an existing option when month/year changes clamp the day count.
- Selected option may scroll into view but the announcement of updated date/time parts and clamped day is unverified.

**E4/E5**
- With focus on each column, test ArrowUp/Down, Home/End, PageUp/Down, Enter/Space, Tab/Shift+Tab and TalkBack swipe/adjustable control gestures.
- Record whether selection changes, scroll position follows, selected option is announced and focus remains stable.
- Test month/year transitions that reduce day count; ensure active descendant is valid and new date is announced.
- Test touch scroll, inertia, pointercancel and settle; compare with QA-6 §20.

No keyboard handler is authorized by this audit; a remediation requires a bounded proposal and approval.

### 2.3 Screenshot gallery

**Source facts**
- Approved screenshots render in a horizontally scrollable strip.
- Each thumbnail opens a lightbox through a wrapper callback.
- A delete action is conditionally rendered for users allowed to delete the screenshot; its button contains only an icon and has no explicit accessible name in the reviewed JSX.
- Upload action is a native button with visible text “Добавить” and opens a hidden file input.

**P1 verification risks**
- Repeated delete buttons may have the same empty or generic computed name, making target identification difficult.
- Verify thumbnail accessible name and whether it identifies screenshot author/date/context; inspect the `ShotThumb` implementation before concluding.
- Horizontal scrolling and hidden scrollbar must not make thumbnails/actions unreachable to keyboard or TalkBack.
- File input is visually hidden; confirm activation, focus, selected filename, upload progress and failure outcome are discoverable.

**E4/E5**
- Navigate every thumbnail and delete/upload action by keyboard and TalkBack.
- Confirm each delete action is associated with its screenshot row and that confirmation/error/success feedback identifies the correct target.
- Test narrow viewport horizontal scrolling, focus auto-scroll, opening/closing lightbox and return focus to originating thumbnail.
- Test file picker cancellation, valid upload, invalid/oversized file, network failure and retry.

### 2.4 Sticker pack and award selector

**Positive source patterns**
- Pack expand/collapse button includes a pack-specific accessible name and `aria-expanded`.
- Each sticker selector button has `aria-label` and `aria-pressed`.
- Pack deletion button has a pack-specific accessible name.
- City, award name and date fields have explicit labels.
- Loading is a status; form errors and success notices use alert/status roles.
- Sticker rendering wraps image/TGS/WebM content in `role=img` with a descriptive emoji/award label; animation canvas/video is hidden from the accessibility tree.

**Risks to verify**
- Nine-column grid is a sequence of native buttons but has no grid/toolbar keyboard model. Tab order may traverse every sticker; verify whether this is acceptable at actual pack sizes.
- Sticker label falls back to “Выбрать эмодзи ” when the pack entry has no emoji; this may yield a non-distinguishing accessible name.
- Selecting a sticker toggles the pressed state but no explicit live announcement of the selection or selection context exists beyond `aria-pressed`.
- Expanded packs can add a large number of controls; verify focus order and whether collapse while focus is inside the pack behaves predictably.
- Pack deletion and award issuance are consequential operations; verify confirmation and focus/feedback behavior in full parent flow, not only this component.

**E4/E5**
- Traverse packs and sticker grid using keyboard and TalkBack; capture accessible names, pressed/expanded state and count.
- Select/deselect a sticker and verify state announcement.
- Expand/collapse a pack while focus is on the disclosure and while focus is inside its sticker grid.
- Remove pack and issue award using synthetic fixtures; verify confirmation, success/error, list refresh and focus target.
- Verify animation does not create repetitive or noisy announcements.

### 2.5 Issued-award collection

**Source facts**
- Loading state uses `role=status`.
- Empty state text is shown only after loading ends and collection is empty.
- Delete button has an award-specific accessible name and becomes disabled while the same award is being deleted.
- Error uses `role=alert` with a retry button.

**E4/E5**
- Verify loading→empty, loading→populated, delete→success, delete→failure and retry.
- Ensure focus after deleting an item moves to a predictable adjacent item or collection heading, without being lost to document body.
- Confirm list updates do not cause repeated/duplicated status announcements.

## 3. Cross-component dynamic collection matrix

| Component | State changes | Key accessibility contract |
|---|---|---|
| Map markers | territories/ownership/coordinates refreshed; zoom changes | stable marker names, focusable actions, pointer gesture separation |
| Date/time wheel | selected value, option count, month/year clamp | active descendant validity, keyboard and touch parity, selected value announcement |
| Screenshot strip | upload/delete, horizontal scroll, lightbox open/close | per-item action names, keyboard reachability, return focus |
| Sticker pack list | loading, add/remove, expand/collapse | named disclosure state, selection state, manageable focus sequence |
| Sticker grid | select/deselect, pack collapse | unique names, pressed state, focus not stranded |
| Issued awards | loading/empty/populated/delete/retry | state announcement, item-specific delete, predictable focus after mutation |

## 4. E4 deterministic fixture set

Run with synthetic local data only:
1. map with zero markers, one marker and many markers;
2. map markers with duplicate/long/formatting-coded territory names;
3. map zoom at min/max and markers near viewport edges;
4. date wheel with short and long month day counts, leap year, year change;
5. wheel with delayed parent update and rapid successive changes;
6. screenshot strip with zero/one/many items, mixed delete permissions;
7. screenshot delete success/failure and upload cancel/success/failure;
8. sticker packs empty, one pack, many packs, empty sticker array, large sticker array;
9. sticker entries with/without emoji and different media formats;
10. collapse pack while focus is within its grid;
11. award issue success/validation failure/server denial;
12. issued award delete success/failure/retry;
13. dynamic list update while focus is on an item/action;
14. screen navigation while an async collection request is pending.

Capture DOM, accessibility tree, computed names/roles/states, focus target, live-region mutations, request fixture, viewport size and exact interaction sequence.

## 5. E5 Telegram Android WebView / TalkBack

For the same fixtures, record:
- Android device/version, Telegram version, WebView version, TalkBack version/settings;
- keyboard availability and input method where applicable;
- spoken label, role, value, selected/pressed/expanded state;
- swipe traversal and focus order;
- gesture conflicts between map pan and marker activation;
- wheel scroll/selection announcement and day clamping;
- screenshot gallery scroll and lightbox return focus;
- sticker grid navigation and selection;
- focus after delete, collapse, retry and navigation;
- no repeated announcements from animated stickers.

## 6. Priority register updates proposed for later review

| ID | Priority | Finding | Status |
|---|---|---|---|
| A11Y-COL-01 | P1 | Date/time listbox has no source-level keyboard navigation handler | Source-confirmed gap; runtime impact pending |
| A11Y-COL-02 | P1 | Screenshot delete icon button lacks explicit accessible name | Source-confirmed gap; computed name/runtime impact pending |
| A11Y-COL-03 | P1 | Map viewport has no source-level keyboard navigation model | Source-confirmed limitation; alternate list route and user impact pending |
| A11Y-COL-04 | P1 | Map marker accessible name relies on title/nested image alt computation | Runtime verification pending |
| A11Y-COL-05 | P1/P2 | Sticker entries without emoji may have non-distinguishing labels | Data-dependent; fixture verification pending |
| A11Y-COL-06 | P2 | Large sticker grid may create long Tab sequence | Runtime/usability verification pending |
| A11Y-COL-07 | P2 | Dynamic collection mutation focus behavior not explicit in reviewed components | E4/E5 verification pending |

These findings should be reconciled into the central accessibility priority register only after E4/E5 evidence and exact affected call-site context are attached.

## 7. Scope boundaries

This audit authorizes no change to:
- map geometry, marker positions/sizes, map pan/zoom, tile behavior or navigation;
- date/time wheel layout, option order, timing, snapping or date rules;
- screenshot gallery order, thumbnail geometry, upload/delete permissions or lightbox behavior;
- sticker grid columns, pack order, selection semantics, award policy or animation;
- screen structure, DOM order, element placement or visible geometry.

Any remediation must be separately proposed, minimally scoped and explicitly approved. Do not redesign a control or add a new navigation surface as an audit side effect.

## 8. Current status

Source-level audit recorded. Keyboard, browser accessibility-tree, Telegram WebView and TalkBack execution **not performed**. Source findings are not presented as runtime-confirmed defects. E4/E5 and visual implementation gates remain **BLOCKED**.
