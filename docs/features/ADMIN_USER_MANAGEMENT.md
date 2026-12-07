# Main inspector user administration

**Status:** current implementation  
**Updated:** 2026-12-07  
**UI source:** `src/features/admin-tools/ManagedUsersPanel.jsx`  
**API service:** `bot/src/features/users/management-service.js`; **API dispatch:** `bot/src/http/router.js` — `/api/admin/users` routes

## Purpose

The main inspector can maintain the managed-user directory. The panel lists verified and pre-registered entries, adds or restores users by Minecraft nickname and Telegram ID, edits those values, and removes an entry. Deleting a verified account is an account-lifecycle operation: the backend locks the account, cleans up its active relations, deletes its profile and directory row, then releases the lock. A pre-registered entry is hidden rather than physically deleted. See [the account-management lifecycle](./USER_MANAGEMENT.md) for the backend invariants and failure behavior.

## Request contracts

| Action | Request |
| --- | --- |
| List | `GET /api/admin/users`, `X-Telegram-Init-Data` header and `cache: no-store` |
| Add | `POST /api/admin/users`, JSON body with `initData`, `mcNickname` and numeric `telegramId` |
| Edit | `POST /api/admin/users/update/:id`, JSON body with `initData`, `mcNickname` and numeric `telegramId` |
| Delete | `POST /api/admin/users/delete/:id`, JSON body with `initData` |

IDs in update and delete paths are URI-encoded. The panel keeps the existing client-side validation: nickname is required; a newly added Telegram ID must be a positive safe integer; both edit fields must be non-empty.

## UI and feedback ownership

`ManagedUsersPanel` owns the list, loading and saving flags, create form and edit state. The app shell supplies `initData`, the shared `Field` and `MinecraftText` renderers, and the existing API error helpers through the `ui` adapter.

Errors and success notices are forwarded to the same `MainInspectorPanel` feedback state as the neighboring admin tools. The initial list load runs when Telegram init data becomes available. Delete uses Telegram WebApp `showConfirm` when available and falls back to the browser's `window.confirm`; a successfully deleted row exits edit mode.

## Invariants

- The component calls the existing admin user endpoints. Route matching lives in `http/router.js`; Worker injects the existing handlers. This UI extraction does not change schema, authorization or persistence behavior.
- The panel stays in its original position between world-map upload and the FAQ editor.
- The empty state, usernames, Minecraft nickname, Telegram ID, validation messages, operation labels and success/error feedback are retained.

## Regression coverage

`tests/managed-users-ui.test.js` checks the module boundary, placement, list/create/edit/delete request contracts, validation, confirmation and shared feedback wiring.
