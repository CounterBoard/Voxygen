# Events and calendar modules

**Status:** current implementation  
**Updated:** 2026-12-07

## Module boundaries

The first extraction isolates reusable date/time rules and the visual date/time picker from the application shell.

| Responsibility | Source |
| --- | --- |
| Time-zone normalization, event wall-clock conversion, date validation, reminder labels and coordinate formatting | `src/features/events/date-time.js` |
| Scroll-wheel calendar and date/time fields | `src/features/events/DateTimeFields.jsx` |
| Image preparation shared by event and home-feature forms | `src/shared/image-utils.js` — `readEventImage` |
| Event listing, reminders, create/edit forms and inspector management | `src/features/events/Events.jsx` — `EventsScreen`, `ProfileEventCreateForm`, `EventInlineEditor`, `EventManagementPanel` |
| Event HTTP handlers and persistence | `bot/src/features/events/service.js` — event listing, creation, editing and deletion; `bot/src/http/router.js` owns HTTP method/path dispatch; Worker composes and injects the handlers |
| Event validation and date rules | `bot/src/features/events/rules.js` — payload normalization, field validation, UTC calendar-month limits and discounted-price calculation |
| Reminder lifecycle | `bot/src/features/events/reminders-service.js` — reminder create/remove, atomic expiry cleanup, lease recovery, retry/backoff, Telegram delivery and status transitions |

The screen and forms now live in `Events.jsx`. Their shared app-wide UI primitives (fields, toast, Minecraft text, error mapping and image preparation) are injected from the application shell through one stable `ui` object. This avoids circular imports and duplicate components while keeping the feature module independent from the app shell.

## Time-zone behavior

- `normalizeTimezoneOffset` accepts fixed UTC offsets from UTC−12 through UTC+14 in 15-minute increments. Invalid values fall back to `UTC+3`.
- User preferences that use a fixed UTC offset are treated as a fixed offset, not an IANA region.
- Calendar conversion helpers also accept IANA time-zone names such as `Europe/Moscow`; `Intl.DateTimeFormat` resolves daylight-saving rules for those names.
- `eventDatePartsTimestamp` converts chosen day/month/hour/minute wall-clock values into a future timestamp and rejects invalid dates or nonexistent wall-clock times.
- `globalExpiryPartsTimestamp` uses an explicit year and validates both date and future time.
- The screen receives the effective offset/readiness from `useUserSettings`. If the initial settings request fails, the event screen displays the settings error and retry action and disables event creation/editing until the timezone is ready; listing events and managing reminders remain available. See [USER_SETTINGS.md](./USER_SETTINGS.md) for request diagnostics and recovery behavior.
- The event creation window uses UTC calendar-month arithmetic with end-of-month clamping.

## Frontend request and refresh lifecycle

- `EventsScreen` loads the event list with `GET /api/events` using the `X-Telegram-Init-Data` header and `cache: no-store`.
- The list loads on mount, refreshes every 60 seconds and reloads when the document becomes visible. A request is aborted when replaced, when the screen is cleaned up or when the app is backgrounded; a request-version guard prevents an older response from replacing newer state.
- A failed list request is shown with a retry action. The screen keeps upcoming events and recent past events (the preceding 24 hours); upcoming and past groups use their respective chronological order.
- Reminder creation uses `POST /api/events/reminder`; removal uses `DELETE /api/events/reminder`. Both send Telegram init data and update the affected event locally after a successful response. Reminder countdown/status labels refresh every 15 seconds and immediately when the app becomes visible.
- Event creation and editing are disabled until the effective timezone is ready. If timezone loading fails, the screen shows the settings error and retry action; event listing and reminder management remain available.
## Validation

`tests/events-service.test.js` verifies that new-event announcements exclude accounts with active deletion locks. `tests/events-date-time.test.js` covers offset normalization, fixed-offset and IANA zone conversion, wall-clock round-tripping, calendar validation, end-of-month arithmetic, event date labels, coordinate cleanup and Russian reminder pluralization. It also checks the scroll-wheel calendar's interaction contract.

`npm test` and the GitHub Actions workflow validate the existing UI contracts and production build. This extraction does not change the event API, payload shape, permissions or database schema.

## Backend service boundaries

The backend event feature is split into three cohesive modules:

- `service.js` owns event reads and create/edit/delete workflows, including authorization, territory eligibility, idempotent creation reservations and new-event announcements. Event announcement recipients are filtered against active account-deletion locks.
- `rules.js` owns reusable event payload validation and pure calendar/price rules. It receives timezone normalization as a dependency and does not access D1 or Telegram.
- `reminders-service.js` owns reminder persistence and delivery lifecycle, including account-deletion-lock guards, atomic expiry cleanup, stale-claim recovery, claim tokens, retry backoff and Telegram delivery. The event service composes it and preserves the existing handler names returned to Worker.

This split does not change event routes, payloads, database schema, cron order or reminder state semantics.

## Event form and mobile layout behavior (2026-12-06)

- After a successful event creation, the enclosing **Create event** section collapses while the event list refreshes.
- Removing an event cover is presented as a full-width destructive button using the same semantic styling, height and rounded geometry as **Delete reminder**.
- Coordinate inputs preserve spaces while the user is typing. Formatting/normalization is applied when the event is submitted or saved, not to the controlled input value on every keystroke.
- The add-territory modal uses equal 12 px outer insets and a scrollable height capped by the dynamic viewport minus those insets, keeping its lower edge above the mobile keyboard when the visual viewport contracts.

**Regression coverage:** `tests/events-toast-ui.test.js`, `tests/events-date-time.test.js` and `tests/voxygen-change-request-ui.test.js`.


## Event cover edit control (2026-12-07)

The **Remove cover** action in the event create/edit forms is a full-width destructive button. The vertical gap above and below it is 8 px; the edit form removes the duplicate wrapper bottom margin and uses the same 8 px gap before its save row. The add-territory modal tracks both `window.visualViewport` resize/scroll and Telegram WebApp `viewportChanged` events, uses the smallest current visible-height signal, scrolls the focused field into view when the keyboard opens, and retains equal content insets at the bottom.


**Regression coverage:** `tests/territory-ui-regressions.test.js` covers cover-button spacing and the Telegram/visual viewport keyboard contract.
