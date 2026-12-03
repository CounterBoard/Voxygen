# Event settings load diagnostics

Date: 2026-12-04

The Events screen depends on the authenticated `GET /api/user-settings` request to obtain the user's timezone before enabling event creation and editing.

Previously, the settings hook rejected non-2xx responses before reading their JSON body. This discarded the API's safe error message and response code, so unrelated failures (including authentication, database/schema errors and server failures) all appeared as the same generic settings warning.

The hook now parses the response body before checking the status and records safe diagnostic metadata in the browser console: HTTP status, API error code and Worker request ID. The visible warning remains generic and does not expose internal server details. Invalid JSON and malformed successful responses are distinguished in diagnostics. The Worker now includes a bounded, credential-redacted exception message in its correlated internal-error log; previously the normal route-exception catch logged only the exception type. Timeout behavior and retry/polling behavior are unchanged.

This change improves diagnosis; it does not establish the cause of any particular production occurrence. Use the logged request ID to correlate a failed request with Worker logs before changing database schema or authorization behavior.
