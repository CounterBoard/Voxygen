# Map-assets deployment status documentation

Date: 2026-12-04

Updated the functional system reference and world-map publication guide with the verified deployment lifecycle:

- Distinguished the `workflow_dispatch` production publication workflow from the push/PR validation workflow.
- Recorded the latest successful publication run (#43049895080, 2026-11-11) and its deployed commit.
- Compared that commit with current map-assets main (32 commits ahead).
- Recorded the latest validation run (#37, successful) without presenting it as a production deployment.
- Explicitly documented that no production deploy was triggered and live runtime availability remains a separate HTTP verification task.

Documentation only. No Worker deployment, map upload, Release mutation or D1 write was performed.
