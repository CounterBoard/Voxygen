# Map-assets deployment status documentation

Date: 2026-12-04

Updated the functional system reference and world-map publication guide with the verified deployment lifecycle:

- Distinguished the `workflow_dispatch` production publication workflow from the push/PR validation workflow.
- Recorded the latest successful publication run (#43049895080, 2026-11-11) and its deployed commit.
- Recorded current map-assets main as `67b3c58debee2ee0a0ffd0f556024b817ab9a024`; PR #5 and PR #6 were documentation-only and did not deploy Worker code.
- Recorded the latest validation run (#41, run id `47338277445`, successful) without presenting it as a production deployment.
- Explicitly documented that no production deploy was triggered and live runtime availability remains a separate HTTP verification task.

Documentation only. No Worker deployment, map upload, Release mutation or D1 write was performed.
