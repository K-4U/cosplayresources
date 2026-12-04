# Global search: Brainstorm / Discovery Notes
Date: 2026-12-03 · Goal: Decide how to build site-wide search over all content (profiles, tips, stores, maybe comments, ...): OpenSearch vs a more "Amplify" way with as little custom code as possible.

## Starting point (from the repo + context7, not from the user)
- **Today there is no global search.** `src/components/layout/AppBarSearchPlaceholder.vue` is a dev-only placeholder in the app bar ("does nothing yet").
- **Per-module list search is 100% client-side**: list pages load everything (`client.models.X.list()` + votes/comments/favourites), then filter in the browser with `matchesSearch()` (`src/utils/textSearch.ts`: accent-/case-insensitive, every word must appear) via `tipSearch.ts` / `storeSearch.ts`. Reason in the code: DynamoDB `contains` filters are case-sensitive.
- **Searchable models** (`amplify/data/resource.ts`): `Profile` (username, nickname, bio, pronouns), `Tip` (title, content, tagIds, requiredMaterials...), `Store` (name, url, description, tagIds), `NewsItem` (title, summary, content), `Comment` (content; soft-deleted rows are anonymised), `Draft` (never searchable: no public read).
- **Visibility rules already exist per model**: public API-key read; Tip/Store/News only visible when `published === true` and `deletedAt` empty; Draft has no public read; Comment has a `deleted` flag.
- **Amplify Gen 2 has NO built-in search** (Gen 1's `@searchable` is gone). context7 (`/aws-amplify/docs`, "search and aggregate queries"): the official Gen 2 recipe = enable PITR + DynamoDB stream on each table -> hand-written CDK for an OpenSearch domain + IAM role + OSIS (OpenSearch Ingestion) pipeline per table -> a custom `a.query()` with a Lambda handler that queries OpenSearch. All custom CDK + Lambda; one pipeline per model; you own the index mappings, auth filtering and cost.
- `a.query().handler(a.handler.function(fn))` (custom Lambda query) is the Gen 2 extension point for any search backend.
- Amplify data filters (`contains`, `beginsWith`) are DynamoDB scans with filter expressions: case-sensitive, no ranking, no cross-model query.

## Summary / key decisions
- **Surface**: app-bar field + `/search?q=` results page (grouped by type), palette hand-off entry only. Works on mobile, shareable URL.
- **Scope v1**: Tips, Stores, Profiles, News. No comments (later = one more group). Never Drafts.
- **Backend**: search Lambda (custom `a.query()`), no OpenSearch. ~$0-5/mo vs ~$200-750/mo. Client-side search rejected by user.
- **Visibility**: public (published, not deleted, + profiles) for everyone; staff (Moderator/Admin) additionally see everything. **Future: group-gated modules** -> search filters by the caller's groups via a per-source rule, not hard-coded roles. Todo added to `todo.md`.
- **Staff scope**: live rows only (unpublished + soft-deleted), badged. Drafts never searched.
- **Matching**: case/accent-insensitive, all words, prefix, weighted ranking (title/name > tags > body), simple typo tolerance on titles/names.
- **Freshness**: Lambda warm-container cache, ~60s TTL; filter per caller at request time.
- **Results UI**: grouped sections (top 5 + "Show all N") + chip row with counts, `?q=&type=`, "50+" when capped, zero/partial states, compact rows reusing list-item looks, staff badges. No mixed ranked list (scores not comparable across types).
- **Profiles**: username + nickname + bio searched (bio lower weight), no opt-out; rows show avatar, username, nickname.
- **Coexistence**: distinct labels; "Search everywhere for 'x'" link on zero list-filter results; `/` = list filter on lists, focuses app-bar field elsewhere.
- **Abuse/limits** (in the Lambda, before searching; counter in a Lambda-only DynamoDB model, 1-min window): signed-in 30/min, min 2 chars, 50 hits/type; guests 5/min per IP, min 3 chars, max 60 chars, 20 hits/type. `RATE_LIMITED` + retry-after -> friendly UI message. No WAF, no sign-in wall.
- **Scale unknown** ("no idea yet") -> design for the small case, keep a seam (one search contract) so the backend can be swapped for OpenSearch later without touching the UI.
- **Confirmed defaults (Q14)**: telemetry `search_performed` (result count + type, NEVER the query text); tests per repo rules (unit: ranker + typo tolerance, visibility per caller/group, limiter; schema-auth test; e2e mock implements search; rest-sync port); Lambda follows project conventions (`withSentry`/`reportError`, `AppSyncResolverEvent`, no bare `console.error`, nl/en i18n).
- **Gotcha to design for**: the query must allow BOTH public API key and signed-in (userPool) callers, and the client must call it as userPool when signed in, otherwise staff/group visibility and the higher limit never apply (the Lambda reads `event.identity` for groups/userId).
- **Cap label**: the cap per type comes from the response (guest 20, signed-in 50), so the UI shows "20+" / "50+" from data, not hard-coded.

## Engine decision (supersedes the "search core" choices above)
- **Decided (user): Python Lambda with tantivy** ("it's just REALLY fast and does a lot of things I prefer for a search engine"). Replaces the hand-written TypeScript core and the MiniSearch idea. Why, from the benchmarks (synthetic data, M2 Pro, Python 3.14 / Node 20, scratchpad `bench/`):
  - Query median at 1k / 5k / 20k docs: hand-written TS 20 / 107 / 445 ms; MiniSearch 0.3 / 1.7 / 8.7 ms; tantivy 0.04 / 0.11 / 0.35 ms.
  - Index build at 1k / 5k / 20k: MiniSearch 92 / 448 / 2030 ms; tantivy 28 / 56 / 234 ms.
  - Matching on a 14-title corpus: tantivy handles swapped letters (`faom`), typo + prefix (`wolrd` -> worldbuilding) and, with a regex query, mid-word (`oam`, `meow`) with no index growth. MiniSearch misses swaps and typo+prefix, mid-word needs a suffix-token trick (index build x4-5). Fuzzy on body text is noisy in every engine -> typos only on title/name fields.
  - Cost: compute is cents either way; the real cost lever is the DynamoDB scan that rebuilds the cache (~750 read units per rebuild at 5k items, ~$4-8/mo worst case for one always-warm container, scales with containers, shrinks with a longer TTL). Language-independent.
  - Package: tantivy wheel 29 MB unzipped (Lambda limit 250 MB); import 20-60 ms.
- **Consequences**: the TS core in `amplify/functions/search/` (step 1) is superseded: port contract/visibility/documents/limiter logic to Python; the TS files and tests get removed once the port exists. Second-language cost accepted: Python versions of Sentry/forbidden/caller helpers + same CloudWatch log format, pytest, `defineFunction` with CDK `lambda.Function` + local `pip install` bundling, rest-sync has a third stack to port.
- **AWS verification (2026-12-03; aws-mcp still not loading, so AWS docs + AWS CLI with the `cosplayresources` SSO profile, region eu-central-1, read-only calls only)**:
  - Lambda runtimes: python3.12 / 3.13 / 3.14 / 3.15 on AL2023 (3.12 deprecates 2028-10-31, 3.13/3.14 on 2029-06-30). All supported runtimes run on x86_64 AND arm64. Limits: 250 MB unzipped incl. layers, 50 MB zipped direct upload.
  - tantivy 0.27.0 wheels on PyPI: `cp311-abi3` (works on Python >= 3.11) for manylinux aarch64 (5.4 MB) and x86_64 (5.2 MB). No runtime dependencies. Cross-platform `pip install --target <dir> --platform manylinux2014_aarch64 --python-version 3.13 --only-binary=:all:` works from a Mac (tested locally): 16 MB unzipped for aarch64.
  - Prices eu-central-1 (AWS Price List API): DynamoDB on-demand reads $0.1525 per million read request units; Lambda $0.0000166667/GB-s x86 vs $0.0000133334/GB-s arm64 (tier 1, ~20% cheaper) -> use arm64. Worst case scan cost (one always-warm container, 5k items, 60 s TTL) ~32M RRU/mo ~= $4.9/mo.
  - Amplify build image: docs say Amazon Linux 2023 default image has Python 3.8-3.11 (3.10 global default). Not confirmed on THIS app's current image (app `cosplayresources`, id in Amplify console; build runs `npx ampx pipeline-deploy` per `amplify.yml`). pip's `--platform/--python-version` flags make the target Python independent of the build image's Python. Check at first build by logging `python3 --version && pip --version`. Fallback with no Python at all: a small Node script that downloads the pinned wheel (zip) and unzips it into the function folder.
  - **NOT confirmed / design risk: caller IP for guests.** AppSync docs: for API-key callers `identity` is not populated; `identity.sourceIp` exists only for Cognito/IAM callers. Direct Lambda resolvers get the whole context incl. `request.headers`, but the docs don't list the headers and `x-forwarded-for` is not documented as one. So the guest-per-IP rate limit (Q13) is unproven. Options: (a) test on a sandbox whether `request.headers['x-forwarded-for']` arrives for API-key calls; (b) if not, one shared bucket for all guests (weak: one abuser blocks every guest); (c) AWS WAF rate rule on the AppSync API (user declined WAF earlier for cost; price not looked up).

## WAF option (guest abuse protection), priced 2026-12-03 (AWS Price List API, eu-central-1)
- AWS WAF (WAFv2) Frankfurt: **$5.00 per web ACL per month**, **$1.00 per rule per month**, **$0.60 per million requests** (first tier; higher tiers apply to bigger WCU), prorated hourly. Optional extras we would NOT need: Bot Control $10/mo per group, Account Takeover $10/mo, Anti-DDoS managed rule $20/mo. => baseline ~ **$6-7/month** for one ACL + one rate rule at our traffic (e.g. 250k API requests/month = $0.15).
- Amplify angle: Amplify Hosting's WAF integration (context7: `defineHosting` + CLOUDFRONT-scope ACL) is for the CloudFront frontend, NOT for the AppSync API. For AppSync: a REGIONAL `wafv2.CfnWebACL` + `CfnWebACLAssociation` in a CDK stack created with `backend.createStack(...)` in `backend.ts`, `resourceArn` = the data API's ARN (`backend.data.resources.graphqlApi.arn`, from CDK knowledge, not confirmed in the Amplify docs). **Create it only on `main`** (like `SENTRY_ENABLED`): every Amplify branch/sandbox deploys its own copy otherwise ($6/mo each).
- What it buys: a per-IP rate-based rule works on the real client IP, so it does not depend on the unconfirmed `x-forwarded-for` in the Lambda. A rule can be scoped to search only (body contains the `search` query name; WAF body inspection is limited to the first bytes of the body) or cover the whole API (every list query is an open API-key endpoint today). Min limit is 10 requests per window (60-600 s). Blocked requests get an HTTP 403 before AppSync is billed. The Lambda limiter stays for per-user tiers and friendly errors.
- Rest-sync: the Quarkus rewrite has no AppSync, so the WAF rule has to be redone there (API Gateway/ALB also take WAF).

## Cloudflare instead of AWS WAF? (raised by the user 2026-12-03)
- Fact: cosplayresources.nl DNS is on Cloudflare (existing records for the Cognito custom domain are deliberately `proxied=false`, see `DEPLOYMENT.md`). **The GraphQL API is NOT behind it today**: the frontend reads the AppSync default endpoint (`*.appsync-api.eu-central-1.amazonaws.com`) from `amplify_outputs.json`; no AppSync custom domain exists in the repo.
- Cloudflare WAF rate limiting (docs): Free = 1 rate-limiting rule with a 10 s counting period; Pro = 2 rules, periods up to 1 min; included in the plan, no per-request charge. Current Pro subscription price not found. Which plan the zone is on: unknown (ask).
- To use it for the API: an AppSync custom domain (e.g. `api.cosplayresources.nl`; AppSync custom domains need an ACM cert in us-east-1 and sit on a CloudFront distribution AppSync creates), proxied through Cloudflare, and the Amplify client configured with that endpoint (main only, like the Cognito domain).
- **Catch: the default AppSync endpoint cannot be disabled** (no native toggle; only an unofficial re:Post answer saying so; the suggested workaround is an AWS WAF host-header rule, i.e. the thing we wanted to avoid). Its URL and the API key are in the public frontend bundle, so anyone can bypass Cloudflare by calling the default endpoint. A Cloudflare limit alone is therefore advisory. A hard gate would be: Cloudflare adds a secret header (Transform rule), and the search Lambda rejects guest searches without it (header values reach the Lambda; verified on the sandbox that custom/forwarded headers arrive). Then guests can only search through Cloudflare, where the rate rule applies.
- **Conclusion (my recommendation, not decided):** keep the Lambda limiter as the real control (verified: client IP available), no AWS WAF now. Treat "API behind Cloudflare" (custom domain + secret header + Cloudflare rate rule, protects the whole API) as its own later task; it is cheap in money but not in setup.

## Sandbox test result: guest IP (done 2026-12-03, temp code removed again)
- Ran a temporary `debugRequest` Lambda query on the user's sandbox, called with the API key (guest).
- **`x-forwarded-for` IS available** in `event.request.headers` for API-key callers. `identity` is null and `sourceIp` is null (as the docs said), so the header is the only source. Other headers present: `cloudfront-viewer-country`, `cloudfront-viewer-asn`, `x-amzn-remote-ip`, `via`, `x-amz-cf-id`, ... (AppSync sits behind CloudFront).
- **Spoof test**: client sends `x-forwarded-for: 1.2.3.4, 5.6.7.8` -> Lambda sees `1.2.3.4,5.6.7.8,<real client IP>,<CloudFront edge IP>`. Client-supplied values come FIRST; the real viewer IP is added after them, then the edge hop. **Rule: the client IP is the SECOND-TO-LAST entry** (`parts[parts.length - 2]`, fall back to the last entry if there is only one). Never the first entry (spoofable). Observed on 2 calls; the "one trusted hop after the client IP" shape is empirical, not documented, so keep a unit test for the parser and re-check it if AWS changes the path.
- Caveat for the guest limit (Q13): many guests can share one IP (university, corporate NAT, convention wifi), so 5/min per IP may be tight; consider ~10-20/min for guests, or a higher IP limit.
- => The Lambda can rate-limit guests per IP without WAF. WAF ($6-7/mo, main only) stays an optional extra for whole-API protection, not a requirement for search.

## Build progress
- **Step 1 done (2026-12-03, uncommitted)**: pure core in `amplify/functions/search/` (`contract.ts`, `text.ts`, `matcher.ts`, `visibility.ts`, `documents.ts`, `rank.ts`) + `search.test.ts` (29 node:test cases, run with `npm run test:lambda -- functions/search`). Not wired into `backend.ts`/schema yet (step 3).
  - Choices made while building (flag if you disagree): Admin always passes a group-gated source, Moderator only if listed (`SOURCE_GROUPS` in `visibility.ts` is where a future gated module is declared); typo allowance 0 / 1 / 2 edits for words <4 / 4-7 / 8+ chars, adjacent swap = 1 edit, typos only in title/name/username/nickname fields; substring match needs 3+ letters; a deleted row shows as `deleted` even if also unpublished; profile hit title = nickname (fallback username), subtitle = username; store hit subtitle = host; contract gained `subtitle`/`excerpt`/`imageKey` fields for the rows. The tokenizer/normaliser is a copy of `src/utils/textSearch.ts` (backend doesn't import from `src/`).
- **Step 1 ported to Python (2026-12-03, uncommitted)**: `amplify/functions/search/search_core/` (`text.py`, `visibility.py`, `documents.py`, `engine.py` = tantivy index, one query per type, weights title 3 > tags 2 > body 1, match kinds exact 3 > prefix 2 > infix 1, title-only typos 1.5) + `tests/` (42 pytest cases: mid-word `oam`/`meow`, swaps `faom`, typo only in title, accents, caps/`capped`, staff vs guest, gated source). Run with `just test-search` (venv in `node_modules/.cache/search-venv`). The TypeScript step-1 files in the same folder are superseded; delete after review.
  - Verified `x-forwarded-for` on the sandbox: real client IP = second-to-last entry (closed flag).
- **Step 2 done (2026-12-03, uncommitted)**: `search_core/limits.py` (`LIMITS` per tier, `guard_query`, `client_ip`, `limiter_key`, `SearchError` + codes `QUERY_TOO_SHORT` / `QUERY_TOO_LONG` / `RATE_LIMITED`) and `search_core/ratelimit.py` (`RateLimiter` over an injected `Counter`, `DynamoCounter` = one atomic `ADD` per search). 67 pytest cases in total.
  - Numbers (all in `LIMITS`, one place): guest 3-60 chars, 20 hits/type, 5/min; signed-in (staff too) 2-100 chars, 50 hits/type, 30/min. The 100-char max for signed-in and the guest 5/min are my picks / still open (5/min is tight for shared wifi: 10-20 would be kinder).
  - Choices (flag if you disagree): guards run BEFORE counting, so a refused query costs nothing; fixed window, row key `search#<user#sub|ip#addr>#<minute>`, TTL = end of window + 60 s; a broken DynamoDB counter FAILS OPEN (reported through `on_error`); `x-forwarded-for` missing, one entry or not an IP -> one shared `ip#unknown` bucket; IPv6 counted per /64; staff searches with member limits.
  - Open for step 3: where the counter table lives (a CDK table in the function's stack avoids a schema model + `schema-auth` entry; TTL on `expiresAt`, partition key `pk`).
- **Step 3 done (2026-12-03, uncommitted)**: Lambda wired, not deployed yet. Python: `search_core/source.py` (scan the 6 tables, own unmarshaller), `cache.py` (60 s warm cache, keeps the old index if a rebuild fails and retries after 10 s), `service.py` (event -> guards -> limiter -> search), `report.py` (Python `reportError`: same `handled_error` JSON line, no Sentry yet), `handler.py`. TS: `functions/search/fn.ts` (CDK Python 3.13 arm64 function, local pip bundling without Docker), `resource.ts` (module: read grants on Tip/Store/NewsItem/Profile/TipTag/StoreTag, env vars, the `SearchRateLimit` table with TTL on `expiresAt`), `search` query + `SearchHit/SearchGroup/SearchResult` types in `data/resource.ts` (apiKey + userPool), `backend.ts` (module registered; `NODE_OPTIONS` now only on Node Lambdas), `search: 'public'` in `schema-auth.test.ts`. 85 pytest cases (incl. one against the real sentry-sdk with a capturing transport), `just check-amplify` and `npm run test:unit` green.
  - The counter table is a plain CDK table in the function's stack (no Amplify model), so it needs no schema or API rule.
  - Expected refusals come back as data (`error` = `QUERY_TOO_SHORT` / `QUERY_TOO_LONG` / `RATE_LIMITED`, `retryAfter`), not as a GraphQL error, so the frontend's data error toast never fires for them.
  - Still unverified until the first sandbox deploy: `python3` + pip on the Amplify build image (`fn.ts` bundles with pip, no Docker); the pip step itself was run locally for linux arm64 (16 MB). Sentry for Python IS wired now (`report.py`, `sentry-sdk==3.0.2`, production only, errors only: no tracing/logs, like the Node Lambdas; the query text is never sent); real failures (index cannot be built, unexpected exceptions) are rethrown so the client's `useData` toasts + reports them too. Expected refusals are returned as data, shown by the /search page (phase 4), not sent to Sentry.

## Suggested build order
1. Search contract (`search(query, {type})` -> hits per type, counts, `capped`, caller tier) + pure core: normaliser, matcher with prefix + typo tolerance, weighted ranker, per-source visibility rule (public / staff / future group). Unit tests.
2. Limiter (counter model + atomic ADD + TTL, userId vs IP key, tiers, `RATE_LIMITED`) + input guards. Unit tests.
3. Lambda (`amplify/functions/search/`), warm cache over 4 tables, `a.query()` with apiKey + userPool auth, wiring in `backend.ts`, schema-auth test. Verify `x-forwarded-for`.
4. Frontend: `useSearch()` behind `useData()`, `/search` view (grouped sections, chips, `?q=&type=`, zero/partial/rate-limited states, staff badges, rows per type), app-bar field replaces the placeholder, `/` focus on non-list pages, palette entry, "Search everywhere" link on empty list filters, `search_performed`, nl/en.
5. e2e mock implements search + e2e spec; rest-sync port; update `todo.md` and frontend/backend instructions.

## Q&A log
### Q1 — Expected content volume (~2 years)
- Asked: hundreds / tens of thousands / hundreds of thousands / no idea.
- Captured: **"No idea yet."** No hard scale requirement, so OpenSearch cannot be justified on volume alone; default to the cheapest thing that works and keep the backend swappable.
- Flags: none.

### Q2 — Where does search live in the UI?
- Asked: app bar field + results page / typeahead / merge into Cmd+K palette / other.
- Captured: user is torn between **Cmd+K palette** and **app bar field + results page**; asked for the `ux-specialist` agent's recommendation. Decision pending that result.
- **ux-specialist recommendation** (read from docs + code, no live server): **app-bar field + `/search?q=` results page as the home, plus ONE palette entry "Search all content for 'x'" that navigates there (hybrid). Do not merge content hits into the palette.**
  - Reach: palette is desktop-only; primary user (cosplayer mid-build looking for a store) is as likely on a phone -> search can't sit behind Ctrl+K. Mobile: search icon in header/drawer opening the same field.
  - Mental model: palette = flat actions, closes on run; mixing "Toggle theme" with store/user/comment hits confuses actions vs content (the shortcuts brainstorm kept content out of it).
  - URLs/a11y: results page = shareable link, working Back, live-region count, real zero-results state; typeahead popover can come later.
  - `/` stays the list's own filter; don't bind `/` globally (on non-list pages it may focus the bar field). Distinct labels: "Search all content" (bar) vs "Filter stores" (panel).
  - Risk: two search boxes on list pages -> distinct labels + "Search everywhere for 'x'" link on zero filter results.
- **DECIDED (user): hybrid.** App-bar field + `/search?q=` results page grouped by type is the home; the Cmd+K palette gets one "Search all content for 'x'" entry that navigates there. No content hits inside the palette. Typeahead popover = possible later.
- Flags: none.

### Q3 — What is searchable in v1
- Asked: which entities; comments separately.
- Captured: **Tips, Stores, Profiles (users), News = in. Comments = NOT in v1** (user took the recommendation; can be added later as one more result group). Drafts never searchable.
- Flags: field-level scope per model (which fields, tag names, profile privacy) not discussed yet.

### Q4 — Backend approach
- Asked: client-side behind a seam / search Lambda / OpenSearch official recipe.
- Captured: user **dislikes client-side search** ("I hate doing search client-side tbh") -> client-side option is out as the end state. Wants a **cost comparison OpenSearch (official Amplify recipe) vs search Lambda** via the AWS MCP before deciding.
- **Cost research** (aws-mcp tools failed to load this session -> used public list prices via web search; NOT account/region-verified):
  - OpenSearch recipe: domain t3.small.search $0.036/h ~= $26/mo + EBS (single node, no replica, not prod-grade); OSIS pipeline $0.24/OCU-h ~= $175/mo per pipeline at 1 OCU (min OCU unverified); recipe = 1 pipeline per table x 4 tables ~= $700/mo (newer pipelines may cover several tables in one: unverified). Total ~$200-750/mo. Free tier 750h t3.small only first 12 months.
  - Search Lambda: scan ~5k items ~= 2k RRU ~= <$0.001/search at $0.125-0.25/M RRU; ~$5/mo at 10k searches, less with warm cache; Lambda free tier covers compute. Total ~$0-5/mo.
  - Recommendation given: Lambda behind a `search(query)` contract so OpenSearch can be swapped in later.
- **DECIDED (user): search Lambda** (custom `a.query()` + Lambda over the 4 tables, ranked server-side), behind one `search(query)` contract so OpenSearch can be swapped in later. Client-side search rejected, OpenSearch rejected on cost for now.
- Flags: none.

### Q5 — Who sees what in results
- Asked: public for all / public + own unpublished / public + staff see everything.
- Captured: **Public + staff see everything.** Plus a **future requirement the user never told Claude before**: later there will be **modules visible only to a specific group** (beyond Moderator/Admin). Not needed right now, but the search design must not hard-code "public vs staff": each searchable source must be filterable by the caller's Cognito groups. User asked to put a todo in `todo.md` to audit the current app against this boundary -> done (section "Group-gated modules (visibility boundary, future)").
- Flags: none (Q6 settled the Draft question).

### Q6 — How far "staff see everything" goes
- Asked: live rows badged / live rows + drafts / live rows no badge.
- Captured: **Live rows only, badged.** Staff also find unpublished and soft-deleted tips/stores/news, with an "Unpublished" / "Deleted" badge. `Draft` working copies are never searched.
- Flags: none.

### Q7 — Matching and ranking
- Asked: same as lists + weighted ranking / plus simple typo tolerance / exactly like the lists.
- Captured: **Plus simple typo tolerance.** So v1 = case/accent-insensitive, every word must match, prefix matching, weighted ranking (title/name > tags > body), edit-distance tolerance on titles/names ("Wolrd" -> "World"). Accept some false positives; pick the max edit distance by word length.
- Flags: none.

### Q8 — Data access and freshness
- Asked: warm-container cache / scan every search / cache + invalidate on write.
- Captured: **Warm-container cache, ~60s TTL.** Index lives in Lambda memory, rebuilt by a 4-table scan at most once a minute per container. Accepted: a just-published/edited item can take up to ~1 min to be findable. Cache must hold what both views (public, staff) and future group-gated sources need (filter per request, don't cache per-caller results).
- Flags: none.

### Q9 — Results page layout
- Asked: grouped top-5 + show all / filter chips + one ranked list / tabs per type.
- Captured: user **leans to filter chips + one ranked list** but "really no idea"; asked the `ux-specialist` agent. Decision pending its recommendation.
- **ux-specialist recommendation: hybrid.** "All" = grouped sections (one `<h2>` per type with count, top 5, "Show all N"); chip row above (All / Tips / Stores / People / News with counts) switches to one type. "Show all N" and the chip are the same state: `?type=tips`. Chips = plain `aria-pressed` toggles or links (not a tablist). **No mixed relevance-ranked list.**
  - Why: (1) scores aren't comparable across types (username hit vs tip-body hit, 50 cap per type) so interleaving is arbitrary and an "All (N)" count would be wrong; (2) known-item search finds the exact hit near top of its group, exploring sees all 4 types on one screen; (3) cheap: one section component + one chip row + one `?type` param; `h1` then `h2` per type, `aria-live="polite"` count line (as `FilterableResourceLayout` does); mobile: sections stack, chips scroll horizontally.
  - Cards: compact rows consistent with list pages (reuse `StoreListItem` / `TipListItem` look; people + news need equivalent rows); staff badges on the row. Hide or grey empty types (count 0).
  - Risk: 50-per-type cap makes counts misleading -> show "50+" when capped; real zero-results state (spelling hint) and partial state (0 stores, 3 tips).
- **DECIDED (user): grouped + chips.** "All" = grouped sections (top 5 + "Show all N"), chip row with counts narrows to one type (`?type=`), "50+" when capped, real zero-results and partial states, staff badges on rows. No mixed ranked list.
- Flags: none.

### Q10 — Profiles in search
- Asked: username+nickname+bio no opt-out / username+nickname only / with opt-out setting.
- Captured: **Username + nickname + bio, no opt-out.** Rows show avatar, username, nickname. Bio matches count at lower weight. Pronouns and social links not searched or shown. Rationale: profiles are already public-read.
- Flags: none.

### Q11 — Coexistence of app-bar search and list filters
- Asked: labels / empty-filter link / `/` behaviour / pass typed query across.
- Captured: **Yes to three**: (1) distinct labels ("Search all content" in the bar vs "Filter stores"/"Filter tips" in list panels); (2) "Search everywhere for 'x'" link when a list's own filter returns zero rows -> `/search?q=x`; (3) `/` stays the list filter on list pages, on non-list pages `/` focuses the app-bar field (never bound globally on list pages). **Not** chosen: carrying the list's typed text into the app bar.
- Flags: none.

### Q12 — Abuse protection
- Asked: cheap guards only / + WAF rate limit / sign-in required.
- Captured (user's own wording, not one of the options): **"Rate limit it in lambda before searching, where authenticated users can search (with cheap guards of course) and unauthenticated users can only do a couple queries per minute with bigger guards."** So: tiered limits enforced inside the search Lambda BEFORE the search runs. Authenticated = generous limit + cheap guards. Unauthenticated = a couple of queries per minute + tighter guards. No WAF, no sign-in wall.
- Implication (mine, to confirm in Q13): a per-container memory counter is not a real limit (many containers), so the limiter needs shared state: a DynamoDB counter item (atomic increment, TTL) keyed by userId (signed in) or client IP (guest); caller IP must be readable from the AppSync event (to verify).
- Repo facts: existing Lambdas (`soft-delete-comment`) are `AppSyncResolverEvent` handlers with `event.identity`, wrapped in `withSentry`/`withForbiddenLogging`, and write tables via `DynamoDBClient` + table-name env vars, so a Lambda-owned counter table fits the existing pattern. `AppSyncResolverEvent` has `request.headers` (AppSync passes client headers incl. `x-forwarded-for`): **to verify at build time**; couldn't confirm via context7.
- Flags: limiter store, numbers, guest IP source -> Q13.

### Q13 — Limiter design and numbers
- Asked: DynamoDB counter 1-min window / same with other numbers / in-memory per container.
- Captured: **DynamoDB counter, 1-minute window**, Lambda-only counter model (atomic ADD + TTL), key = userId (signed in) or client IP via `x-forwarded-for` (guest). **Signed-in: 30 searches/min, min 2 chars, 50 hits per type. Guests: 5 searches/min per IP, min 3 chars, max 60 chars, 20 hits per type.** Over limit -> `RATE_LIMITED` error with retry-after; UI shows a friendly message. Check order: validate input -> rate limit -> search. One tiny DynamoDB write per search.
- Note: guests get only 20 hits per type, so the results UI's "50+" cap label becomes "20+" for guests (cap comes from the response, not hard-coded).
- Flags: IP header availability to verify at build time.

### Q14 — Completeness check
- Asked: defaults I'd assume (telemetry, tests, Lambda conventions) / nothing to add.
- Captured: user **kept all three defaults** (telemetry without query text, tests per repo rules, Lambda conventions). Nothing else added.
- Flags: none.

## Open flags (pending input)
- Verify `x-forwarded-for` is present in `AppSyncResolverEvent.request.headers` for API-key callers (build time).
- (none)
- (none)
- (none)
