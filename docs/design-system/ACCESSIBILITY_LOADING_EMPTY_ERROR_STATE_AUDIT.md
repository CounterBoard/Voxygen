# Accessibility Loading, Empty and Error State Audit

**Дата:** 30 декабря 2026 года  
**Статус:** source-level audit; runtime announcement and timing verification pending.  
**Scope:** core screens and representative flows: home/map/list, Events, territory detail, customization, shared fields/toasts, FAQ and profile refresh.

## 1. Source snapshot

| Source | Blob SHA | Scope |
|---|---|---|
| `src/App.jsx` | `f92deec09c14ed274e9ee5a40a0e9fe1151bc32d` | shared Field/TextAreaField, FixedToast, map/list loading and empty states, FAQ, profile and territory errors, treasury |
| `src/features/events/Events.jsx` | `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1` | timezone pending, event list empty/error, event editor validation, event management loading/empty |
| `src/features/territory-details/TerritoryDetail.jsx` | `a73dea49a2dc10478deea45ba3aa0e4bcf29f9ec` | details load error and stale-territory refresh error |
| `src/features/customization/CustomizationScreen.jsx` | `4b3b37c6f603090e5f86dc4ed9cebe08da2755bf` | account/data loading, filters, empty results, create/purchase/reorder errors and achievement recheck |
| `src/features/world-map/useWorldMap.js` | `b9f604787d65c9a5eb09b1d57dedaf8be6b081da` | map fetch lifecycle (cross-reference QA-5 and QA-6) |
| `src/features/profile/useTelegramProfile.js` | `37f3b617f9d06e543ca84b2136443e5403fa1771` | profile load/retry/identity refresh (cross-reference transition audit) |

## 2. State inventory

| Surface | Loading | Empty | Error / retry | Source-level accessibility observation |
|---|---|---|---|---|
| Home map | Map preparation wrapper uses `role=status`, `aria-live=polite`, label “Подготовка карты”. | No map image path eventually exposes map error or “Карта ещё не загружена” plus retry. | Retry is a native button. | Status wrapper may be empty while request is pending; verify whether the screen reader announces a useful loading message and whether it is removed/updated at completion. |
| Rating/list view | Root data refresh state exists, but this view has no dedicated loading status in the inspected branch. | “Городов пока нет…” rendered when `territories.length===0`. | Root territory error is separately rendered as `role=status` with retry and last-successful-data wording. | Empty content is not conditioned on `territoriesHasLoaded` in the shown branch; verify initial-load vs genuinely empty distinction and announcement order. |
| Events | `loading` state gates the empty message; no explicit loading status appears in the main event list markup. | “Предстоящих ивентов пока нет.” rendered only when not loading and upcoming list is empty. | Main list error uses `role=status`, with retry button; timezone pending/error also uses status. | A first load can present a blank list area without a loading announcement. Error is status rather than alert; test urgency and whether retry is discoverable. |
| Territory detail | `detailsLoading` exists in component state. | No dedicated empty state found in reviewed top-level section. | Details error and parent territory refresh error both use `role=status` and retry. | Verify two simultaneous status messages are not redundant and that loading is announced. A stale-data message correctly distinguishes last-loaded territory data; confirm it is understandable when spoken. |
| Customization | Account balance uses ellipsis while account loading. Full catalog/account loading state is tracked. | “Визуалов по выбранным фильтрам нет.” appears when filtered result is empty and no error is set. | Main `error` block is a plain `div`; several purchase/create/reorder/visibility failures share it. Achievement recheck success uses `role=status`. | The empty result condition is not explicitly gated on initial data readiness in the rendered condition; test for premature empty announcement. Shared error text has no explicit live role. |
| Shared fields | Native controls remain in DOM. | Not applicable. | Shared `Field` and `TextAreaField` use `aria-invalid` and `role=alert` when an error is supplied; `aria-describedby` points to error/hint. | Positive reusable pattern, but only callers that supply a label/hint/error receive the full relationship. |
| Toast | Short-lived portal content. | Not applicable. | `FixedToast` maps error to `role=alert`/assertive and other outcomes to `role=status`/polite. | Positive pattern. Verify actual announcement, timing, interruption and whether the 2.6s/4.3s visual lifetime is sufficient; do not extend or change without evidence. |
| FAQ | Loading text uses `role=status`. | Empty text is not a normal state; save rejects empty text. | Load error uses `role=alert` and retry; save error uses shared alert. | Good explicit load/error pattern; verify focus remains meaningful on retry and after load completion. |
| Treasury | Balance/data load is asynchronous. | No explicit empty balance state required. | Deposit errors appear in a plain error div; success uses FixedToast. Insufficient balance is sent to toast. | Verify error/insufficient balance and success are announced, and idempotent retry token semantics remain intact. |

## 3. Provisional risks requiring E4/E5

### A11Y-STATE-01 — initial loading is not consistently announced (P1 verification)
- Events has a loading state but no explicit loading status in the primary list rendering.
- Customization tracks account/full-load state, but the result grid's empty message is based on filtered item count and error only.
- The map status wrapper has a label but may not contain changing human-readable text while pending.
- Required: inspect accessibility tree and live-region mutations from initial mount through success/failure, including slow network and cached data.

### A11Y-STATE-02 — empty state may be confused with not-yet-loaded (P1 verification)
- Rating/list empty text depends on `territories.length===0`; the root has `territoriesHasLoaded` state but the shown empty branch does not use it.
- Customization's “no visuals for selected filters” condition is `!filtered.length && !error`; initial `data=null` also yields an empty array.
- Required: use deterministic delayed fixture responses to record whether an empty message appears before first successful load and whether it is announced. This is a source-backed condition, not proof that the flash is observable in production.

### A11Y-STATE-03 — errors use inconsistent announcement urgency (P1/P2)
- Main Events list and TerritoryDetail errors are `role=status`; form validation errors use `role=alert`.
- Customization, treasury and several admin error containers are plain `div`; some operations route failures through FixedToast.
- Required: map each user-triggered failure to one announcement, verify no silent failures or duplicate announcements, and determine whether assertive interruption is warranted. Do not blanket-convert every error to `alert`.

### A11Y-STATE-04 — retry/focus lifecycle (P1 verification)
- Retry controls exist for event list, timezone, territory data, map, FAQ and profile.
- Required: verify focus remains on or returns to a meaningful control after retry; loading state is announced; repeated activation is handled; error is cleared/replaced; stale data remains clearly identified.

### A11Y-STATE-05 — dynamic result updates (P2 verification)
- Customization account scope, filters, visibility, purchases and reorder operations update displayed content.
- Events refresh can add/remove cards; territory refresh can replace rows; treasury updates balance and dispatches a currency-changed event.
- Required: verify selected filter/account and current focus are retained or moved predictably, and result counts/success are discoverable without forcing focus into the result grid.

### A11Y-STATE-06 — validation and financial feedback (P1 verification)
- Shared fields provide a strong `aria-invalid`/described-by pattern where used.
- Some financial fields are direct inputs with placeholder-only naming; insufficient balance may be reported via a short-lived toast.
- Required: validate field name, invalid state, association, amount/unit, operation outcome and safe retry; verify no duplicate transaction when users retry after uncertain network outcome.

## 4. E4 deterministic state-transition fixtures

For each core surface, run the following distinct fixtures:
1. delayed success (at least 2 seconds);
2. immediate success with empty collection;
3. non-empty success;
4. network failure before response;
5. server validation failure;
6. authorization/role denial;
7. partial/stale-data response where supported;
8. retry succeeds;
9. retry fails again;
10. data changes while the screen is backgrounded;
11. slow response arrives after the user navigates away;
12. two independent requests resolve in reverse order where the source has request-version protection.

Record the exact fixture response, request timing, DOM before/after, accessibility tree, live-region text mutations, focused element and announcement transcript. Use a fresh browser profile and synthetic identities; never use production endpoints.

## 5. E5 TalkBack matrix

Run the same scenarios in Telegram Android WebView with TalkBack:
- initial mount and first loading announcement;
- empty result vs still loading;
- recoverable error and retry;
- destructive or financial validation failure;
- success toast and its expiration;
- background → foreground refresh;
- result count changes while a control is focused;
- screen switch while a request is pending;
- stale data with warning banner;
- network loss/recovery and repeated retry.

Capture Android version, device, Telegram build, WebView version, TalkBack version/settings, role fixture, screen recording where permitted, spoken transcript and exact steps.

## 6. Positive patterns to preserve

- Shared Field/TextAreaField connect invalid state and error/hint text through `aria-invalid` and `aria-describedby`.
- FixedToast distinguishes assertive error from polite status.
- FAQ loading/error states expose status/alert and retry.
- Map preparation wrapper has a labelled status region.
- Event editor validation errors use `role=alert`; event save/delete notices use status.
- Root territory/profile errors retain last-known data context and provide retry.

Do not remove or duplicate these announcements when implementing any separately approved remediation.

## 7. Scope boundaries

This document does not authorize:
- changing loading/empty/error copy or duration;
- adding skeletons, spinners, banners, or new layout elements;
- changing polling, retries, request cancellation, stale-data policy, or mutation behavior;
- changing role visibility, permissions, financial operation/idempotency behavior, event lifecycle or territory data;
- changing DOM order, screen structure, element placement or visible geometry.

Any remediation must be a separate bounded proposal, preserving current flows and requiring explicit approval.

## 8. Current status

Source-level inventory recorded. E4 deterministic fixture runs and E5 TalkBack announcement tests have **not** been executed. No runtime accessibility defect is claimed as confirmed by this document. Visual implementation gate remains **BLOCKED** pending isolation, baseline and E4/E5 evidence.
