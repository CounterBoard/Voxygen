# Accessibility Audit: Forms, Validation, Submission and Draft Retention

**Дата:** 30 декабря 2026 года  
**Статус:** bounded source-level audit; rendered accessibility tree, network-failure interaction and Telegram Android WebView verification pending.  
**Scope:** field naming/label association, required and length constraints, input normalization, validation feedback, submit state, duplicate prevention, retry behavior and preservation of user-entered drafts.

## 1. Reviewed source snapshot

| Source | Blob SHA | Scope |
|---|---|---|
| `src/App.jsx` | `f92deec09c14ed274e9ee5a40a0e9fe1151bc32d` | Shared Field/TextAreaField, add-territory form, FAQ save and treasury deposit |
| `src/features/events/Events.jsx` | `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1` | Event creation/edit, reminder input, image selection and idempotent submission |
| `src/features/territory-details/TerritoryFeedbackPanel.jsx` | `44af7e01cd6c2c34614c5dcb49a6e363f67ff032` | Rating, review, reply, edit and delete forms |
| `src/features/territory-management/CityManagementProfile.jsx` | `ce2443809a7b65c9d2cfda93d5d54ca7818ccd74` | Territory rename/additional info, resident invite/add, recruitment description and management actions |
| `src/features/admin-tools/ManagedInspectorsPanel.jsx` | `e22023b547fc416bba7d75dd41e962634dc882ca` | Inspector identifier input and add/remove |
| `src/features/admin-tools/ManagedUsersPanel.jsx` | `365611b370b76140b1ba99dddbfd2a22bd3755d2` | Minecraft nickname and Telegram ID create/edit forms |
| `src/features/customization/CustomizationScreen.jsx` | `4b3b37c6f603090e5f86dc4ed9cebe08da2755bf` | Visual create/edit form, price, category, image and numeric achievement values |
| `src/features/settings/GlobalSettingsPanel.jsx` | `d2cafe39ffaf465a4d4739887a2696b7d2b644c1` | Theme access list, global settings and expiry date/time |
| `src/features/world-map/MapUploadPanel.jsx` | `87a19be9758f7ee2e95be80449f6919d2bc39f77` | Map file type/size/dimensions, upload progress, timeout and publication resume |

This is a bounded source review of the listed components, not a claim that every form or every backend validation rule in the repository has been exhaustively audited. Server-side validation remains authoritative and must be inspected alongside any future form-specific implementation.

## 2. Shared field semantics

### Positive source patterns
- Shared `Field` and `TextAreaField` generate stable IDs with `useId`; when a caller supplies `label`, a native `label htmlFor` is associated with the control.
- Shared fields support `aria-invalid`, `aria-describedby`, a linked hint or error element, and `role="alert"` for a field-level error.
- Native inputs, textareas, selects, checkboxes, range inputs and file inputs are used in many flows.
- Event title and description have explicit maximum lengths (160 and 542); territory additional information is limited to 542 characters in the UI.
- Several submit controls become disabled while a request is in flight, and the event creation flow preserves an idempotency key after an uncertain request result.

### Source-level risks
- The shared field label is optional. Many call sites supply only a placeholder (e.g. admin user fields, inspector identifier, visual name/categories/price, and some territory-management inputs). Placeholder text is not a persistent programmatic label.
- Some forms place a visible text label adjacent to a field but do not associate it using `label htmlFor` or `aria-labelledby`; verify the computed accessible name rather than assuming nearby text labels the input.
- `required` is not consistently exposed as a native attribute. Requiredness is often enforced by custom submit checks, disabled buttons, or server responses. The accessibility tree may therefore not expose required state.
- Form-level errors are frequently rendered as a toast or a separate alert rather than associated with the invalid field. The user may hear an error but not which control needs correction.
- Shared Field/TextAreaField support linked errors, but reviewed callers do not consistently pass their `error` prop. This is a usage gap, not a defect in the shared primitive.
- Native date/time semantics are implemented through the custom DateTimeFields listbox controls; see the keyboard audit for its separate interaction model. Do not treat it as a native date input.

## 3. Validation and normalization inventory

| Flow | Source-backed behavior | Verification gap |
|---|---|---|
| Add territory | Submit is disabled until name, coordinates and (except main inspector) owner are non-empty after trimming | No field-specific error or explicit native required state is apparent in the reviewed form; inspect malformed coordinate and owner response paths |
| Event creation | Title trimmed; max 160; description capped at 542; start time must parse, be future-dated and within creation window; account generation is checked | Empty-title feedback uses a toast, while date/account errors use form-level error; test announcement and focus destination |
| Event coordinates | Input is normalized by `formatEventCoordsInput`; place selection can populate coordinates | Verify paste, partial input, sign/decimal handling, caret preservation and invalid-value explanation |
| Event cover | PNG/JPEG/WebP processing; invalid image clears file input and reports error | Verify file picker return, same-file reselect, validation announcement and draft retention |
| Event reminder | Non-digit characters are stripped; positive safe integer required | No explicit field label/required state is visible in the reviewed reminder input; verify empty/zero/very large values |
| Inspector | Trimmed value; numeric-only values treated as Telegram ID, otherwise username | No explicit length or format validation is visible in the component; verify username with/without @, whitespace, oversized input and numeric overflow against server rules |
| Admin user | Minecraft nickname and positive safe-integer Telegram ID required; ID input strips non-digits | No visible maxLength or linked field errors; verify numeric overflow and server rejection |
| Visual catalog | Name, categories, price; price strips non-digits; achievement fields use numeric min/max; image read/validation before save | Verify min/max, decimals, huge integer values, blank name, tag syntax and image replacement/error behavior |
| Territory additional info | Trim/compare before save; text is sliced to 542 in the input handler | Native maxLength is also set; verify paste and restored server value boundaries |
| Resident invite/add | Identifier is trimmed and routed to invite or roster action according to mode | Input is cleared after awaited helper call; helper catches its own errors, so a failed request may still clear the entered identifier (see §5) |
| Review/comment/reply | Comment is trimmed and cleared after successful request; edit state clears after success | Reply composer clears its local text when invoking the parent send callback; verify whether a failed reply preserves the draft |
| Global theme access | Usernames split on newline/comma/semicolon, leading @ removed, trimmed and lowercased | No visible per-entry validation/length limit; verify malformed names, duplicates and rejected list behavior |
| Map upload | MIME allowlist, non-empty file, max 90 MB, square dimensions; XHR has 10-minute timeout; publication poll resumes from localStorage | Verify retry after timeout/abort, same-file reselection, progress announcements and stale resume marker behavior |

The table records client source behavior only. It does not replace server-side constraints, which must be checked before changing any validation rule.

## 4. Submission lifecycle and retry behavior

### Event creation — positive idempotency pattern
- The request key is scoped to account generation and is stored in form state after the first attempt.
- The key is retained when the request fails or its result is uncertain; a retry can replay the same operation rather than create a duplicate.
- Editing the draft after an attempted request invalidates the old request key.
- A successful response clears the form and request key.
- The response explicitly distinguishes a replayed event from a newly created event.
- E4 must simulate a server commit followed by a lost response, retry, account-generation change and draft edit. Verify exactly one event exists and the UI message matches the result.

### Other submit flows
- Several forms clear their input only after an apparent successful response (e.g. inspector and managed-user creation, comment creation); confirm exact behavior under non-2xx, malformed JSON, network loss and server-side partial success.
- Some handlers catch errors internally and return normally. A caller that clears input after awaiting such a helper may interpret a handled failure as success. The resident add/invite path is a concrete source-level candidate: `post()` catches and sets an error but does not rethrow; `addResident()` then clears `residentNick` after awaiting it.
- Reply composer clears its local value in the click callback as it invokes `onSend`; parent async reply handling catches failures. Verify whether text is lost when the request fails.
- Several edit forms keep draft state while the editor remains open on failure; verify state after component remount, modal close, route change and refresh rather than assuming persistence.
- Disabling a submit button prevents some concurrent clicks but does not by itself prove keyboard activation, duplicate request suppression, or safe retry after a transport timeout.

## 5. Candidate findings

| ID | Priority | Source evidence | Runtime status |
|---|---|---|---|
| A11Y-FORM-01 | P1 | Optional shared label; multiple placeholder-only field call sites | Accessibility-tree name inspection pending |
| A11Y-FORM-02 | P1 | Requiredness often implemented in handlers/disabled state rather than native required semantics | Required-state and screen-reader test pending |
| A11Y-FORM-03 | P1 | Form-level errors are not consistently linked to the invalid field | Focus and announcement test pending |
| A11Y-FORM-04 | P1 | Resident identifier is cleared after a helper that catches request failure and resolves normally | Deterministic failure test pending |
| A11Y-FORM-05 | P1 | Reply composer clears its local draft before parent async completion | Deterministic failure test pending |
| A11Y-FORM-06 | P1 | Event creation has deliberate idempotency/replay behavior that can be broken by careless retry changes | Lost-response/replay test pending |
| A11Y-FORM-07 | P2 | Inspector, admin user and theme access inputs have no visible client maxLength in reviewed markup | Server contract and boundary tests pending |
| A11Y-FORM-08 | P2 | Numeric sanitization and custom validation differ between amount, ID, reminder and catalog fields | Paste/IME/overflow/locale test pending |
| A11Y-FORM-09 | P2 | File picker errors, replacement and re-selection paths need focus/status verification | Browser and Android picker test pending |
| A11Y-FORM-10 | P2 | Global errors/toasts may not identify the specific field or move focus to a useful recovery point | E4/E5 announcement and recovery test pending |

P1/P2 are audit priorities, not confirmed production defects. No P0 is assigned from source inspection alone.

## 6. E4 deterministic browser matrix

Use isolated synthetic actors and deterministic network responses. For each form, record field role/name/required/invalid/value, label association, error relationship, focus before and after submission, request count, draft contents and resulting server fixture.

1. Empty submit, whitespace-only values, valid minimum and maximum values.
2. Values just below/at/above each known client and server boundary.
3. Cyrillic, Latin, combining marks, emoji, RTL text, leading/trailing whitespace and long unbroken strings.
4. Paste, cut, select-all, undo, IME composition, decimal separator and mobile numeric keyboard input.
5. Native required semantics versus custom disabled-submit behavior.
6. Invalid submit: verify error is announced once, identifies the affected field and leaves focus/draft in a recoverable state.
7. Server validation error, 401/403/409/413/429/500, malformed JSON, network rejection and timeout.
8. Retry after failure, including whether the original request may already have committed.
9. Event idempotency: server commits but response is dropped; retry same key; edit draft; change account generation.
10. Resident add/invite failure and reply failure: verify draft is not silently discarded.
11. Image/file invalid type, oversize, corrupt image, same-file reselection, remove/replace, picker cancel and upload timeout.
12. Navigate away, close modal, reopen, remount and reload: record which drafts are intentionally retained or reset.
13. Keyboard-only and accessibility-tree pass for every control; verify field error associations and focus order.
14. Confirm no request is sent for locally rejected values and no duplicate write is sent by rapid activation.

Do not use production API, Telegram transport, production D1 or real accounts. QA-1—QA-5 isolation gates remain prerequisites.

## 7. E5 Telegram Android WebView matrix

Record Android, Telegram, Android System WebView and TalkBack versions. Test:
- TalkBack field name, role, required/invalid state, hint and error association;
- focus and keyboard visibility after invalid submit;
- numeric keyboard, decimal separator, paste, IME composition and text selection;
- draft retention after keyboard dismissal, modal close/reopen, network loss and retry;
- Telegram file picker cancel, invalid file, same-file reselect and preview removal;
- slow network and app background/foreground during upload or submit;
- repeated activation and duplicate prevention;
- portrait/landscape, font/display scaling and modal scroll with keyboard open;
- successful, rejected and replayed event creation with understandable status announcements.

Capture accessibility-tree evidence, screen recordings/transcripts, network request counts, draft state and task completion result.

## 8. Scope and implementation boundary

This audit authorizes no change to field order, layout, element geometry, copy, length limits, accepted input formats, validation policy, request payloads, idempotency keys, persistence, retry behavior, role permissions, financial behavior, APIs or Worker logic.

Any remediation requires a separate proposal with the exact field and source locations, server/client contract, error and draft lifecycle, request/replay implications, keyboard/TalkBack impact, geometry impact and regression plan, followed by explicit approval.

## 9. Current status

The listed forms and their client-side validation/submission paths have been reviewed at source level. E4 deterministic failure/retry/draft tests and E5 Telegram Android WebView/TalkBack tests remain **NOT EXECUTED**. The visual implementation gate remains **BLOCKED**.
