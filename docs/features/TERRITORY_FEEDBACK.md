# Territory ratings and reviews

**Status:** current implementation  
**Updated:** 2026-12-15  
**UI source:** `src/features/territory-details/TerritoryFeedbackPanel.jsx`  
**Backend service:** `bot/src/features/territories/feedback-service.js`; **API dispatch:** `bot/src/http/router.js`; **composition:** `bot/src/worker.js`

## Purpose

The territory detail page embeds a feedback panel for rating territories and managing reviews. The backend service owns rating persistence and score aggregation inputs, review creation/edit/removal, manager replies and review listing. Review authors are displayed by their Minecraft nickname (`mc_nickname` / the stored author nickname); Telegram usernames are not a fallback for review identity. Screenshot upload, moderation, deletion and image delivery are owned by `bot/src/features/territories/screenshots-service.js`.

## Request contracts

| Action | Request |
| --- | --- |
| Save rating | `POST /api/ratings` with `{ initData, territoryId, integrity, comfort, atmosphere, detail }` |
| Add review | `POST /api/comments` with `{ initData, territoryId, text }` |
| Refresh reviews after create | `GET /api/comments?territoryId=...` |
| Add manager reply | `POST /api/comments/reply` with `{ initData, commentId, text }` |
| Edit review | `POST /api/comments/update` with `{ initData, commentId, text }` |
| Delete review | `POST /api/comments/delete` with `{ initData, commentId }` |
| Edit reply | `PATCH /api/comments/reply` with `{ initData, commentId, text }` |
| Delete reply | `DELETE /api/comments/reply` with `{ initData, commentId }` |

`http/router.js` owns the supported route declarations and delegates to handlers composed by Worker from `createTerritoryFeedbackService`. The frontend receives aggregate scores and the current viewer's own rating through `GET /api/territories`; it does not need a separate list of individual ratings. The unused `GET /api/ratings` route has been removed. `POST /api/ratings` remains the write endpoint.

## Module boundaries and dependencies

- `feedback-service.js` owns the authenticated rating/review handlers and review/score-related persistence.
- Worker injects authentication, role/manager checks, D1 initialization, score calculation, Telegram notifications, achievement evaluation, formatting and JSON response helpers.
- `calculateTerritoryScores` remains in Worker for now because the achievement service also consumes it; the feedback service receives the same function through dependency injection.
- `requestInspectorRating` is also exported by the feedback service; the router delegates the endpoint to the injected handler. It remains a distinct inspector-notification workflow rather than a user rating write.
- Screenshot upload, listing, moderation, deletion and image delivery are owned by `bot/src/features/territories/screenshots-service.js` and are intentionally kept separate from ratings and reviews.

## Invariants

- Rating criteria remain integrity, comfort, atmosphere and detail, each an integer from 1 through 5.
- Verified-user requirements, manager self-rating prohibition, inspector rating path, resident weighting, 20-hour cooldown and race-safe cooldown update remain unchanged.
- Score aggregation still weights resident ratings at one third and keeps the existing recent-vs-older sample weighting.
- A successful rating still notifies managers when the displayed score changes and triggers territory achievement evaluation.
- Review creation enforces a limit of one review per user on each territory page (per Telegram ID and territory, across all roles) in the INSERT statement, then notifies managers and evaluates achievements. The database-side conditional insert keeps the limit race-safe; a second review attempt returns HTTP 429 with `Максимальное кол-во отзывов на этой странице территории для Вас – 1`.
- Only the review author or main inspector can delete a review; a review with a manager reply cannot be edited.
- Deleting a review does not show a browser confirmation dialog: the request starts immediately, the review is removed from the panel after the API confirms success, and the success notification text is exactly `Отзыв удалён`. Deleting a manager reply remains a separate action and still asks for confirmation.
- Only territory managers can create, edit or delete replies. The first reply still notifies the review author. Each reply INSERT/UPDATE/DELETE also rechecks the actor's verified owner/manager relationship, approved-territory status and absence of an account-deletion lock inside the write statement. Review edits and review/reply deletions likewise recheck the acting account's deletion lock at the write boundary, closing races where deletion starts after the initial authentication check.
- Review-list responses provide the nickname snapshot as `mc_nickname` and the author's resolved `skin_url`, derived from the stored skin texture through the same shared `skinUrlFromTexture` helper used by profile/member avatars. The feedback panel renders the shared `AvatarHead` component beside the nickname at 28 × 28 px with an 8 px corner radius matching the edit and delete controls; edit and delete review actions are also fixed square 28 × 28 px controls. A missing or unresolved skin uses the same profile avatar fallback rather than guessing a Java skin from the nickname.
- Review-list responses provide the nickname snapshot as `mc_nickname`; the frontend displays that nickname and never substitutes `telegram_username` when rendering an author. `POST /api/comments` also returns the newly created review with its `mc_nickname` snapshot; the frontend displays that response immediately and refreshes the list with browser caching disabled, preventing a stale first-render identity.
- Editing a review recalculates the author's current role (`user`, `inspector` or `main_inspector`) and persists it with the text update. The UI updates the role immediately and reloads the review list so the **Инспектор** badge and role-based ordering reflect promotions and demotions.
- Clicking the edit button for a review that is already being edited cancels edit mode and restores the review's current original text in the display; it does not send an update request. Clicking the edit button for another review continues to open that review for editing.
- Review and manager-reply edit rows use a fixed 44 × 44 px primary confirmation action with the Lucide `Save` glyph. The separate `Check` glyph remains for the rating-success acknowledgement.
- The review text and edit-field row have no extra bottom margin; the card's existing 12 px (`--theme-space-3`) padding supplies the bottom inset, matching the left/right inset. In edit mode, the author's nickname row keeps its 12 px gap before the edit field.
- Existing approved-territory filtering, response field names and reply normalization are preserved. Individual rating rows are no longer exposed through a separate unauthenticated list endpoint; aggregate scores and the viewer's own rating continue to be returned by `GET /api/territories`.

## Regression coverage

- `tests/territory-feedback-service.test.js` covers rating permissions/side effects, review quota atomicity, the created-review nickname snapshot, reply-protected review editing, write-time manager authorization for replies and review-list response shape.
- `tests/territory-feedback-ui.test.js` covers frontend routes, payloads, cooldown behavior, role-specific controls, nickname-only author labels, immediate review deletion with the exact success notice, retained reply-deletion confirmation, full-width edit rows with square confirmation actions and the 12 px edit-mode spacing rhythm.

- The manager reply publish control uses a solid primary-purple background, the primary contrast (white) icon and the same 10 px corner radius as the adjacent reply input.
