# Map-assets deployment status documentation

Date: 2026-12-04

Updated the functional system reference and world-map publication guide with the verified deployment lifecycle:

- Distinguished the `workflow_dispatch` production publication workflow from the push/PR validation workflow.
- Recorded the latest successful publication run (#43049895080, 2026-11-11) and its deployed commit.
- Recorded current map-assets main as `bbc7de19bb658e9871d635455563892cd5f4af5d`; the intervening PR #5 was documentation-only and did not deploy Worker code.
- Recorded the latest validation run (#39, run id `47333765677`, successful) without presenting it as a production deployment.
- Explicitly documented that no production deploy was triggered and live runtime availability remains a separate HTTP verification task.

Documentation only. No Worker deployment, map upload, Release mutation or D1 write was performed.
