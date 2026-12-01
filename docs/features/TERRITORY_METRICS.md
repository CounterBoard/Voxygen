# Territory rating metrics

**Status:** current implementation  
**Updated:** 2026-12-02  
**Runtime:** `bot/src/features/territories/metrics-service.js`

## Responsibility

Calculates curator and community territory scores from rating history for feedback and achievement evaluation.

## Invariants preserved

- Player and inspector ratings are read newest-first with the existing `created_at DESC, id DESC` tie-break ordering.
- Each rating score remains the sum of the four category values multiplied by 0.5.
- Resident player ratings retain one-third weight; other player ratings and inspector ratings retain full weight.
- The two most recent inspector ratings and five most recent community ratings form the recent group. When older ratings exist, recent and old group averages are combined 50/50.
- Vote count remains the total number of player ratings, not a weighted count.

## Regression coverage

- `tests/territory-query-and-admin-services.test.js` covers the resident weighting, recent-rating cutoffs, ordering and vote count.
