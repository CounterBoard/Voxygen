# Events and calendar modules

**Status:** current implementation  
**Updated:** 2026-12-14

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
- The event creation form is session-only: its fields and selected cover image are kept in component memory and are not written to `localStorage` or restored after a page/app restart. Legacy `voxygen:event-create-draft:*` entries from earlier versions are removed when the form mounts. No draft-restoration toast is shown. Request idempotency keys remain in component state for retries during the current session.
- After a successful event creation, the **Создать ивент** section collapses and the event list refreshes. The create form and both edit forms use a full-width danger-style **Убрать обложку** button consistent with **Удалить напоминание**. In the create form, the gaps from the cover preview to **Убрать обложку** and from **Убрать обложку** to **Опубликовать ивент** are both 8 px. Both event-edit interfaces use the same 8 px gaps between the cover preview, **Убрать обложку** and the save controls. Collapsing an expanded event card clears its inline edit state, so reopening the card does not reopen the editor.
- When publishing a new event without a title, the form shows the red error toast **«Укажите название»**.
- Event creation and editing are disabled until the effective timezone is ready. If timezone loading fails, the screen shows the settings error and retry action; event listing and reminder management remain available.
- The coordinate field in event creation and both event-editing interfaces preserves spaces while the user types. Typing `/` automatically inserts one space before and after that newly entered separator where missing (for example, `930/1260` becomes `930 / 1260`); existing separators are left unchanged when another `/` is typed elsewhere. This also works when the slash is the last typed character. Automatically inserted spaces remain editable: Backspace/Delete operations do not reinsert them, so users can remove either space manually. Formatting is applied on non-deletion input and when the event is saved; trailing spaces are not removed mid-entry.
## Event deletion and retention

- Deleting an event by its creator or the main inspector immediately sets `active=0`, clears `image_data` and cancels pending/sending reminders. The event row is retained temporarily as a tombstone; the cover image is not retained after explicit deletion.
- The scheduled cleanup removes an inactive event and its reminders after 24 hours from its deletion/update timestamp. Events that were not explicitly deleted are removed 24 hours after `event_at`. Both paths are processed in the same D1 batch.
- Completed `event_create_requests` reservations are retained while their event row exists, even after 30 days, so the idempotency key cannot silently expire while the event remains live. After the event row is purged, the reservation remains until the 30-day age window expires.
- Replaying a completed request after its event row has been purged returns HTTP 409 and does not recreate the event. A genuinely new publication must use a new request key.
- The cleanup remains read/write only in the scheduler/event workflow. The admin D1 diagnostics endpoint reports event/request retention metadata but never performs cleanup.

## Validation

`tests/events-service.test.js` verifies the event cleanup retention windows. `tests/events-write-guards.test.js` verifies creator/inspector deletion clears the cover image and that a completed request cannot recreate a purged event. New-event announcements exclude accounts with active deletion locks. `tests/events-date-time.test.js` covers offset normalization, fixed-offset and IANA zone conversion, wall-clock round-tripping, calendar validation, end-of-month arithmetic, event date labels, coordinate cleanup and Russian reminder pluralization. It also checks the scroll-wheel calendar's interaction contract.

`npm test` and the GitHub Actions workflow validate the existing UI contracts and production build. This extraction does not change the event API, payload shape, permissions or database schema.

## Backend service boundaries

The backend event feature is split into three cohesive modules:

- `service.js` owns event reads and create/edit/delete workflows, including authorization, territory eligibility, idempotent creation reservations and new-event announcements. Event announcement recipients are filtered against active account-deletion locks.
- `rules.js` owns reusable event payload validation and pure calendar/price rules. It receives timezone normalization as a dependency and does not access D1 or Telegram.
- `reminders-service.js` owns reminder persistence and delivery lifecycle, including account-deletion-lock guards, atomic expiry cleanup, stale-claim recovery, claim tokens, retry backoff and Telegram delivery. The event service composes it and preserves the existing handler names returned to Worker.

This split does not change event routes, payloads, database schema, cron order or reminder state semantics.
