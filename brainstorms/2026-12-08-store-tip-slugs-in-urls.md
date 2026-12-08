# Store & Tip slugs in URLs: Brainstorm / Discovery Notes
Date: 2026-12-08 · Goal: Replace UUIDs with slugs in URLs for stores and tips

## Summary / key decisions
- Context found: routes are `src/modules/stores/views/[id]/` and `src/modules/tips/views/[id]/` (index + edit). `src/utils/slugify.ts` exists. Users already route by `[username]`.

## Q&A log
### Q1 — Slug source & uniqueness
- Asked: source/uniqueness/rename behavior
- Captured: stored unique slug; regenerated on rename; numeric suffix on collision; old URLs must still work via a redirect ("referer") to the new slug.
- Flags: ~~how to store old slugs~~ resolved in Q2
### Q2 — Redirect mechanism
- Captured: `previousSlugs` list on each Store/Tip; lookup by slug, fall back to previousSlugs and redirect to canonical. NO UUID fallback (prod doesn't exist, no legacy links).
### Q3 — Uniqueness enforcement
- Captured: client-side check via `slug` secondary index on Store and Tip (small race window accepted); no Lambda claim.
### Q4 — Slug source fields
- Captured: Store from `name`, Tip from `title`; existing slugify; fallback `store`/`tip`; reserved `add`/`edit`; recomputed on name/title edit, old slug → previousSlugs.
### Q5 — Internal UUID scope
- Captured: UUID stays PK and for all relations (comments, feedback, search, notifications, featured); slugs only in URLs. Views resolve slug → entity, then use entity.id. All link builders switch to slug.
### Q6 — Backstop
- Captured: nothing more. In scope: rest-sync after commit, e2e mock + seed updates, tests for redirect/collision.

## Summary / key decisions (final)
- Stored `slug` (secondary index) + `previousSlugs` on Store and Tip; slug from name/title via slugify, suffix on collision, regenerated on rename, old slugs redirect; no UUID fallback; UUID remains internal key; client-side uniqueness check.

## Addendum (implementation)
- **News added** (user request): same slug scheme from `title` (fallback `news`); routes `news/views/[slug].vue` and `news/admin/[slug].vue`.
- **Search Lambda**: hits carry `slug` (stores, tips, news); search routes link by `hit.slug || hit.id`.
- **Deviation from Q2**: a UUID in the path (and an old slug) still resolves and redirects to the canonical slug, because many producers only know ids (notifications, feedback routes, audit log, duplicate-of links, draft edit paths). Resolution order: slug, UUID, `previousSlugs`.
- Canonical URL is swapped with `history.replaceState` (no remount).
- Unverified (no deploy): the same `bySlug` index name on all three tables; data source role may Query the index.
- Rest-sync to the Quarkus/CDK branch is still pending after commit.
