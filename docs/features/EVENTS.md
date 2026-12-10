# Events

**Status:** current implementation  
**UI source:** `src/features/events/Events.jsx`  
**API source:** `bot/src/features/events/service.js`

## Creation and editing UI

- The **«Убрать обложку»** action is rendered as a full-width danger button in both the event creation form and event editor. It uses the same danger surface, border, radius and control height as **«Удалить напоминание»**.
- After a successful event creation, the **«Создать ивент»** accordion collapses and the event list is refreshed. Failed publication leaves the form open so the user can correct the problem or retry.
- Removing a cover clears the selected image and the file input; event creation/editing request contracts and image processing remain unchanged.

## Regression coverage

- `tests/events-create-ui.test.js` covers the cover-removal action in both forms and the successful-create collapse callback.
- Existing event service and reminder tests remain the source of truth for API, scheduling and notification behavior.
