# Operations guide deployment and map publication order

Date: 2026-12-04

Corrected the operations guide against the current map publish service and the maintainer-confirmed Cloudflare deployment workflow:

- Commits to main trigger the configured Cloudflare Git integration deployment; this is separate from GitHub Actions validation.
- Map publication dispatches the map-assets workflow before persisting the source URL and MIME type in D1.
- Documented the partial-failure case where GitHub accepted a workflow dispatch but the subsequent D1 batch failed; the pipeline may continue independently, so operators must inspect the run by mapVersion and preserve the source asset while it may be in use.

No application code, Worker configuration, D1 schema or deployment settings changed.
