# Graph

Public graph viewer with restricted editing, hosted at https://dev.shaunrance.com/graph/ . The project is deployed independently from the dev-home index and the Parsons archive.

## Application

The original D3 interface is retained. Public viewers can inspect products and connections. Editors enter through `/graph/edit/`, where Cloudflare Access signs them in; the Worker independently verifies the Access JWT's signature, issuer, audience, expiry, and editor email. Writes also require a same-origin request and the last-read version. Failed saves keep the edit form open. The old browser password, PHP file writes, and authorization-header logging are not used.

Only the `public/` output is served. PHP, source/configuration files, tests, and the original JSON filename are never public assets. The graph itself is intentionally public through `/graph/api/data`.

## Storage

The `DB` binding uses Cloudflare D1 (`graph-data`). First use creates the schema and imports `worker/seed.js` with INSERT OR IGNORE. Subsequent deployments never overwrite saved data. The seed reproduces the GitHub snapshot from commit c9b12ca4133bb28933ec9a46d8dccb0adc8641d0: 76 nodes, 63 links, 19 categories, last updated May 2025. The previous dev.shaunrance.com/graph/ returned 404 when checked before migration.

Each successful save increments a version. Stale versions receive 409 rather than overwriting another editor. A SQLite trigger retains the previous version in `graph_history`, with the saving editor and timestamp in `graph_state`. Export/back up D1 independently of source control; changes made through the graph do not commit to GitHub. Storage is not a live sync with DreamHost.

## Build and deploy

- Production branch: main
- Root: /
- Build: `npm test && npm run build`
- Deploy: `npx wrangler deploy`
- Node: 24 or later for the SQLite-based tests
- Wrangler: 4.148 or later (D1 auto-provisioning supported)

Connect this repository to its own Cloudflare Worker build. The Wrangler configuration defines the exact `/graph` and `/graph/*` routes. The dev-home Worker owns the dev.shaunrance.com/* fallback route; more specific project routes take precedence.

The build copies only src/index.html, graph.js, sidebar.js, and style.css into public/graph. The checked-in public/graph/api.js is the browser API adapter. `worker/index.js` serves the API and restricts asset paths. The worker seed is bundled server code, not an openly downloadable asset.

## Editor configuration

Editing fails closed until all three Wrangler vars are configured:

- ACCESS_TEAM_DOMAIN: your Cloudflare Access team hostname, such as your-team.cloudflareaccess.com (no scheme)
- ACCESS_AUD: Application Audience (AUD) tag for the Graph editor Access application
- EDITOR_EMAILS: comma-separated explicit editor email addresses

Create an Access self-hosted application for `dev.shaunrance.com/graph/edit*`, with an Allow policy restricted to those email addresses. Public `/graph/` and `/graph/api/data` remain outside this application. Email one-time codes can be used without creating shared passwords. Add editors to both the Access policy and EDITOR_EMAILS. Do not use a bypass policy. Workers.dev and preview URLs are disabled, and the origin checks the signed JWT even if accessed another way.

## Checks

Run `npm test` and `npm run build`. Tests use Node's real SQLite engine for schema/history/version behavior and generate RSA-signed JWTs to test authentication. On the live site verify public viewing, editor sign-in, a successful save/reload, access denial for an unlisted editor, and asset/API paths. Record the final Cloudflare resource IDs and deployment status in docs/deployment.md.
