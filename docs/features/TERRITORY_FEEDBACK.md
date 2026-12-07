# Territory ratings and reviews

**Status:** current implementation  
**Updated:** 2026-12-07  
**UI source:** `src/features/territory-details/TerritoryFeedbackPanel.jsx`  
**Backend service:** `bot/src/features/territories/feedback-service.js`; **API dispatch:** `bot/src/http/router.js`; **composition:** `bot/src/worker.js`

## Purpose

The territory detail page embeds a feedback panel for rating territories and managing reviews. The backend service owns rating persistence and score aggregation inputs, review creation/edit/removal, manager replies and review listing. Screenshot upload, moderation, deletion and image delivery are owned by `bot/src/features/territories/screenshots-service.js`.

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
- Review creation still enforces the five-review per-user/per-territory quota in the INSERT statement, then notifies managers and evaluates achievements.
- Only the review author or main inspector can delete a review; a review with a manager reply cannot be edited.
- Only territory managers can create, edit or delete replies. The first reply still notifies the review author. Each reply INSERT/UPDATE/DELETE also rechecks the actor's verified owner/manager relationship, approved-territory status and absence of an account-deletion lock inside the write statement. Review edits and review/reply deletions likewise recheck the acting account's deletion lock at the write boundary, closing races where deletion starts after the initial authentication check.
- Existing approved-territory filtering, response field names and reply normalization are preserved. Individual rating rows are no longer exposed through a separate unauthenticated list endpoint; aggregate scores and the viewer's own rating continue to be returned by `GET /api/territories`.

## Regression coverage

- `tests/territory-feedback-service.test.js` covers rating permissions/side effects, review quota atomicity, reply-protected review editing, write-time manager authorization for replies and review-list response shape.
- `tests/territory-feedback-ui.test.js` continues to cover frontend routes, payloads, cooldown behavior and role-specific controls.

## Review identity, role refresh and control geometry

- Review authors are displayed by their Minecraft nickname (`mc_nickname` / `author_mc_nickname`) before any Telegram username fallback. The create flow refreshes the same review payload, so the nickname is visible immediately rather than only after reopening the territory.
- Editing a review re-resolves the author's current role and writes that role with the edited text. The inspector badge therefore reflects promotions and demotions at the time of the edit, in either direction.
- Review/reply edit fields fill the available content width; confirmation controls are fixed square buttons. Reply publication uses the primary Purple action color, white icon contrast and the same 10 px corner radius as the adjacent reply field.
- Nickname confirmation controls in the unauthenticated profile state use a full-width field and full-width confirmation action within the profile's existing horizontal inset.

**Regression coverage:** `tests/territory-feedback-service.test.js`, `tests/territory-feedback-ui.test.js` and `tests/voxygen-change-request-ui.test.js`.


## Review card spacing (2026-12-07)

Review cards use a single vertical flex layout with an 8 px gap between the author/action row, review text or edit field, manager reply and reply composer. The author/action row and review text/edit field no longer combine independent bottom margins, so the distance below the review text and edit field matches the distance around the edit/delete controls.

**Regression coverage:** `tests/territory-ui-regressions.test.js`.
