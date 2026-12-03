# Plenty release candidate 2.4.0
Decision: local review build only. Do not deploy or merge into the live environment yet.

## What changed
- The first setup is shorter and has an obvious next step. A nickname is optional, a grocery-only week is supported, budgets accept cents and a zero buffer stays zero.
- Backup restore validates before writing, creates and verifies a new local profile, and does not replace the active profile. A failed write is handled without replacing existing data. The local profile picker is not a security boundary on a shared browser.
- The service worker caches only the public shell and removes known legacy Plenty caches on activation. Account responses and authenticated requests are not intercepted. The local release blocks external connections and includes a restrictive browser policy; recipe links and several imported fields receive additional output checks.
- The local release excludes the account widget, blocks deployed account endpoints unless separately enabled, and leaves the server URL importer off. Build and preview configuration do not run database migrations. Six verified duplicate root test files were removed from the candidate; legacy hosting assets and differing exports were intentionally preserved.

## How to verify
From a checkout of this branch, run `npm test`. For the local candidate build set `PLENTY_RELEASE_MODE=local` and run `npm run build`, then `npm run serve`. The app is then available through the localhost address printed by the server.
1. In a clean browser profile, choose EUR, one person, a €70 budget and a €0 buffer. Try the grocery-only route; add a household staple, mark one as already at home and record an actual checkout total. Refresh and verify that the budget, remaining total and list still agree.
2. Repeat on at least one mobile Safari and Android Chrome device. Check small-screen readability, keyboard navigation and offline use after initial load. Use made-up data.
3. Export a backup and restore it. Confirm the original profile remains unchanged and the new profile opens. Confirm a malformed or failed restore does not replace the original. Test an update from the previous release before placing the first production build.
4. Ask Dennis to independently review the changes and verify that only public assets enter Cache Storage, that any old app shell is updated and that accounts/endpoints are unavailable in the local candidate. For cloud later, use a separately provisioned site and dedicated test Identity, database and blob storage, not real customer data.

## Open release gates
- On this repository a push to main can publish GitHub Pages. The pre-existing Netlify setup may use the same Identity/database for previews and production. Confirm hosting settings and isolation before opening even a remote branch or PR. No GitHub refs or production settings were changed.
- No manual browser pass was completed in this environment; the remote browser could not reach the isolated test server. Automated tests are not a certification and do not cover every document shape, supported mobile device, or deployed configuration.
- Do not enable cloud without separate confirmation and tests for consent before transfer, handling of health and receipt data, account isolation, transactional imports, and verifiable deletion/failure recovery. Existing production data access and retention settings have not been verified.
- Keep live recipe URL import disabled until it has a separate network and privacy review. Local profiles should not be used as privacy barriers on a shared device/browser.
- Brand strategy starts only after Simone and Dennis have reviewed the candidate and the remaining release gates.

## Scope
Static review of onboarding, app-shell caching, local backup/profile data, optional account and recipe service, deployment and repository layout. Verification: clean build and automated tests with synthetic data (Node 24); remote GitHub CI on Node 20 and mobile end-to-end flows remain open.
