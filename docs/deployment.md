# Deployment

Prepared December 3, 2026 (Pacific).

- Repository: shaunrance/graph, main
- Public URL: https://dev.shaunrance.com/graph/
- Editor URL: https://dev.shaunrance.com/graph/edit/
- Worker: graph
- D1: graph-data; final resource ID pending provisioning
- Local checks: five Worker tests passed, build and syntax checks passed
- Dataset: user explicitly approved public publication of the existing dataset
- Editor sign-in: locked until allowed email addresses and Access settings are configured
- Live deployment and browser checks: pending

Initial data is the existing GitHub snapshot: 76 nodes, 63 connections, 19 categories. Deployments use INSERT OR IGNORE and never overwrite saved data. The dev-home fallback route serves the project index; this Worker owns only /graph and /graph/*.
