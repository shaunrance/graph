# Deployment status

Verified December 3, 2026 (Pacific).

- Repository: https://github.com/shaunrance/graph ; production branch main
- Public URL: https://dev.shaunrance.com/graph/
- Editor URL: https://dev.shaunrance.com/graph/edit/
- Worker: graph
- D1 database: graph-data
- D1 ID: 4dfb5def-aa70-405c-b7a8-f2fcd4b7d470 (pinned in Wrangler configuration)
- Routes: dev.shaunrance.com/graph and dev.shaunrance.com/graph/*
- Production build: npm test && npm run build ; deploy: npx wrangler deploy ; root: /
- Preview builds, workers.dev, and preview URLs disabled
- Initial successful Cloudflare build: f2e3eabc-0e6f-4c97-bbbb-fd3e22011170
- Initial deployed commit: f173366085c715668bb3e510685456233281f4cd
- Initial Worker version: 4b8b58a7-5047-4a64-89c8-1882b3720915
- Five Worker tests passed locally and in the Cloudflare build; frontend build passed
- User explicitly approved public publication of the existing dataset
- Browser checks: public D3 graph rendered; product detail panel opened with disabled fields and no save/delete controls; /graph redirected to /graph/; editor endpoint rejected unsigned access
- Editor sign-in: pending allowed email addresses and Cloudflare Access application setup. All write endpoints fail closed until configured.

Data imported from the existing GitHub snapshot: 76 products, 63 connections, 19 categories. The previous dev.shaunrance.com/graph/ returned 404 before migration. Initialization uses INSERT OR IGNORE, so future deployments never reset saved graph data. The database retains prior versions on successful edits; source control is separate from live data.

The dev-home Worker owns dev.shaunrance.com/* as a fallback. The graph routes take precedence. The root-domain LinkedIn redirect and Parsons archive are separate.
