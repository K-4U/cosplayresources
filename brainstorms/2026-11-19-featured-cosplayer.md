> **DONE** 2026-11-20 · commit 9deb7de "test(featured): e2e mock data and Playwright specs"
> Built over: ae16f4c ca0236a e9466ea 3e3f987 d62686e e9b32f2 ac99e2a

# Featured cosplayer: Brainstorm / Discovery Notes
Date: 2026-11-19 · Goal: Show rotating featured cosplayer photos (cosplayer + optional photographer, linked to CR profile or Instagram) in the home page `intro-decoration-frame`, with an admin page to upload photos, add data and manage the rotation.

## Context found in codebase
- `src/views/index.vue`: `<figure class="intro-decoration">` with an empty `<span class="intro-decoration-frame">` (4:3 aspect ratio, dashed frame, tape decoration, `aria-hidden="true"` right now). Only shown in the guest/unauthenticated home view.
- Modules live in `src/modules/*` (AppModule with `key`, `groupActions`, `guestFrontPageComponent`); admin pages in `src/modules/<mod>/admin/*.vue`, surfaced on `/admin` via route meta `adminCard` + `subject`.
- `Profile` model has `username` and `socialLinks` (json, includes `instagram` handle). Public profile route: `src/modules/users/views/profile/[username]`.
- Storage (`amplify/storage/resource.ts`) has `screenshots/*`, `profile-pics/{entity_id}/*`, `public/*`. Admin group can write/delete; guests can read `screenshots/*` and `public/*`.
- Cognito groups include Admin, Moderator (News uses Moderator for CRUD).

- Images are served via CDN: `getAssetUrl(key)` in `src/utils/assetUrl.ts` -> `https://cdn.cosplayresources.nl/{key}`. The CDN distribution (`amplify/custom/cdn.ts`) fronts the WHOLE bucket with OAC and a single default behavior -> anything in the bucket (incl. `featured/originals/*`) would be publicly fetchable via CDN if the path is known. (resolved: block originals at CDN).

## Summary / key decisions
- Credits (cosplayer + photographer) can be a linked CR member (picker by username) OR free text name + Instagram handle.
- Consent handled offline by admin; no in-app opt-in flag.
- Admin page access: Admin + Moderator (same as News).
- Home page rotation: auto-cycling carousel over active entries (needs a11y pause control).
- Carousel: ~6s interval, pause on hover/focus, visible pause button, prev/next + dots, random start slide, crossfade, no autoplay with prefers-reduced-motion, ordered by admin-set sort order.
- Entry fields: picture, alt text (required), character/series, event/location + year, active flag, sort order, cosplayer credit, optional photographer credit.
- Images: one photo per entry; original stored full-size in S3; event-driven (S3-triggered) function auto-creates resized variants in S3.
- Storage: `featured/originals/{id}.*` (admin/mod read+write, private from guests) -> S3-triggered Lambda (sharp) -> WebP variants at `featured/resized/{w}/...` (e.g. 480/960/1600), guest-readable via CDN with srcset. No existing resize function in repo; CDN construct exists in `amplify/custom/cdn.ts`.
- Entry stays inactive until the Lambda has finished and flagged variants ready; admin sees 'processing' state.
- Links: always show both icons: name links to CR profile (members only) + separate Instagram icon when a handle is available (member's profile handle or free-text handle).
- Data model: new `FeaturedCosplay` model + new `featured` module (key 'Featured', Admin+Moderator CRUD, guest read).
- Member credit: store `userId` + snapshot (display name, handle); home page resolves live from Profile (public API key read exists on Profile) with snapshot fallback if profile deleted. Admin may set an optional per-entry Instagram override (even for members).
- Precedence: admin override > profile Instagram; member display name = nickname -> username -> snapshot.
- Admin UI: `/admin/featured` list (thumbnail, processing/ready status, active toggle, drag-to-reorder, delete) + add/edit pages sharing one form component (upload w/ preview, cosplayer + photographer credit, alt text, character, event, year). No live preview, no bulk upload (for now).
- i18n: free-text fields (alt, character, event) single language, not translated; UI labels via en/nl locale files.
- Takedown: deactivate or delete from admin; delete removes original + all variants from S3 (+ CDN invalidation).
- Audience: guests AND logged-in users. NOTE: `intro-decoration` currently exists only in the guest landing; logged-in dashboard (`v-if="user"` branch in `src/views/index.vue`) has no hero/frame  (resolved: see Dashboard).
- Dashboard: reuse the guest intro banner (heading, CTAs, frame) for everyone; extract hero into one component shown above the dashboard for logged-in users too.
- CDN must block `/featured/originals/*` (CloudFront function/behavior returning 403; change in `amplify/custom/cdn.ts`); originals admin-only via S3 access.
- EXIF: user chose to KEEP metadata in variants (copyright tags survive; note GPS/location data also survives -> user's call).
- Upload limits: JPG/PNG/WebP, max 15 MB, min 1200px wide; validated client-side + Lambda rejects non-images.
- Cropping: contain (letterbox), no crop, whole photo visible in frame -> no focal point field needed.
- Member picker: v-autocomplete over Profile (username/nickname) + 'not a member' toggle -> free text name + Instagram.
- Also in scope: sandbox seed entries (amplify/custom-seed), tests, active-entry cap + CDN cache duration.
- Cap: max 12 active entries, enforced in admin.
- Cache: immutable variants (unique key per upload/version), 1-year CDN cache; delete still invalidates.
- Tests: Playwright mock e2e + Lambda tests with sample images (user picked 'Lambda tests too'; confirm whether Vitest for pure logic is also wanted -> flag).
- Seed: entries seeded with bundled royalty-free placeholder images in sandbox.
- Carousel implementation: Vuetify's built-in `v-carousel` (already installed, v4.0.7; no new dependency). Native: `cycle`, `interval` (default 6000), `continuous`, arrows, delimiters (keyboard accessible, aria-labelled), `v-model`. NOT native: pause on hover/focus, pause button, reduced-motion handling -> bind `:cycle="playing && !hovered && !focused && !reducedMotion"` with a small wrapper (plain `@mouseenter/@focusin` + `matchMedia`, no @vueuse in project). Use `height="100%"` inside the 4:3 frame (default is 500), `v-img contain` for letterbox. Alternatives (Embla/Swiper) rejected: extra dependency + theme clash.
- Caption under photo: Character, event year; 'Cosplayer: X [icons] · Photo: Y [icons]'; photographer line hidden when unknown.
- Fallback (none active / loading / error): keep today's empty dashed frame.
- Post-grill decisions (Q23-Q27): frame stays landscape 4:3 but the ratio is one switchable setting (`FEATURED_FRAME_RATIO` -> `--featured-frame-ratio`); caption placement is switchable `below` (default) / `overlay` (`FEATURED_CAPTION_MODE`); credits use icons (Instagram + placeholder CR icon, name stays plain text) plus an optional Instagram post link per entry; Instagram like/comment counts are out of scope; logged-in users get a lighter showcase ("Welcome back!" + carousel, no marketing copy/CTAs); replacing a photo keeps the old one live until the new one is ready; Moderators get Admin nav access; S3 trigger via EventBridge + cleanup mutation `removeFeaturedCosplay` (raw model delete disabled); seed via pre-resized placeholders.

## Q&A log
### Q1 — Who is featured
- Asked: members, outside people, or both?
- Captured: Both. Member picker or free text (name + Instagram).

### Q2 — Consent
- Asked: do members need to opt in?
- Captured: Admin handles consent offline. No in-app opt-in.

### Q3 — Access
- Asked: who manages featured photos?
- Captured: Admin + Moderator.

### Q4 — Rotation
- Asked: how does rotation work?
- Captured: Auto-cycling carousel (not random/scheduled).
- Follow-ups: interval, pause/reduced-motion, order, show only active entries. (Resolved in Q5)

### Q5 — Carousel behaviour + fallback
- Captured: ~6s, pause on hover/focus, prev/next + dots, random start (recommended set accepted). Fallback = keep empty dashed frame.

### Q6 — Fields + images
- Captured: fields = alt text (required), character/series, event/location + year, active flag + sort order. One photo per entry. "Full size stored in S3, and a script that auto-resizes it in S3 as well (event driven)" -> S3 trigger lambda generating resized variants.

### Q7 — Storage layout + processing state
- Captured: originals/ -> Lambda -> resized/{w}/ (recommended). Entry inactive until variants exist (Lambda writes a ready flag on the entry).

### Q8 — Link behaviour
- Captured: "Always show both icons" (CR profile icon/name link + Instagram icon when available). Free-text credit has no CR link.

### Q9 — Data model
- Captured: new FeaturedCosplay model + new `featured` module (recommended).

### Q10 — Member data resolution
- Captured: userId + live resolve + fallback snapshot. Optional per-entry Instagram override allowed. (Open: precedence override vs profile handle; display name = nickname or username?)

### Q11 — Precedence + admin UI scope
- Captured: override wins; nickname -> username. Admin UI = list (+reorder/toggle/delete) and add/edit form. Excluded: preview, bulk upload.

### Q12 — i18n
- Captured: single free-text fields; UI chrome translated en/nl.

### Q13 — Takedown
- Captured: deactivate or delete; delete cleans S3 originals + variants (and CDN cache).

### Q14 — Audience + caption
- Captured: shown to guests and logged-in users (placement in dashboard TBD). Caption format accepted as recommended.

### Q15 — Logged-in placement
- Captured: reuse guest intro banner for everyone (extract to component).

### Q16 — CDN + originals
- Captured: block originals at the CDN.

### Q17 — EXIF
- Captured: keep metadata in variants (declined recommended strip). Risk noted: GPS/camera data is publicly served.

### Q18 — Upload limits + cropping
- Captured: JPG/PNG/WebP, 15MB, min 1200px wide. Display = contain/letterbox, no focal point.

### Q19 — Member picker + backstop
- Captured: autocomplete picker. User wants seed data, tests, and cap/cache settings covered.

### Q20 — Cap + cache
- Captured: max 12 active; immutable 1-year cached variants.

### Q21 — Tests + seed
- Captured: Lambda tests too (on top of e2e); seed with bundled placeholder images.

### Q22 — Carousel library (user follow-up)
- Asked by user: which carousel; use an existing library, don't hand-write.
- Captured: use Vuetify `v-carousel` (verified in installed source). Only the pause logic is glue code.

### Q23 — Frame ratio + caption placement
- Captured: frame stays landscape 4:3 (matches today's dashed frame), photos letterboxed (`contain`), height capped on mobile/tablet. The ratio is ONE switchable setting (`FEATURED_FRAME_RATIO` in `src/modules/featured/config.ts` feeding the `--featured-frame-ratio` CSS custom property) so it can become 3:4 / 4:5 later without touching components.
- Captured: caption placement is switchable via `FEATURED_CAPTION_MODE: 'below' | 'overlay'` (optional `captionMode` prop on the showcase). Both variants are built; default `below` (solid surface under the frame, no text over the photo) until decided. `overlay` uses an OPAQUE `surface-raised` bar via Vuetify `v-overlay`.

### Q24 — Credit icons + Instagram post link
- Captured: credits use icons: Instagram icon (`mdi:instagram`) for Instagram links and a CR icon (placeholder asset until the real one exists, swappable in one place) for the CR profile link. The name is plain text.
- Captured: each entry gets an optional `instagramPostUrl` (validated `https://www.instagram.com/(p|reel|tv)/{shortcode}/`, normalised without query), shown as an Instagram-icon link in the caption.

### Q25 — Instagram like/comment counts
- Captured: out of scope. The linked posts live on the cosplayer's/photographer's own accounts (third-party posts) and Instagram's official API only returns counts for posts on accounts that authorise our app; scraping violates their terms. Revisit only if CR itself posts the featured photos (then: Meta app + token in Secrets Manager + hourly scheduled Lambda).

### Q26 — Logged-in users, replace behaviour, Moderator access
- Captured: logged-in users get a lighter showcase: "Welcome back!" heading + subtitle on the left, carousel on the right, no marketing copy/CTAs (single `h1`); guests keep the hero. Empty/loading: guests keep the dashed frame, logged-in users get the column collapsed.
- Captured: replacing a photo keeps the old photo live until the new one is ready (pending upload lives in `pendingUpload`; promoted by the resize Lambda in one conditional update).
- Captured: Moderators see the Admin nav link (both layouts) and can open the `/admin` hub (previously Admin only).

### Q27 — Trigger, deletion and seeding
- Captured: S3 trigger via EventBridge (not `defineStorage` triggers / `addEventNotification`, to avoid storage<->function stack cycles and get prefix filters).
- Captured: delete is a custom mutation `removeFeaturedCosplay(id)` (Admin + Moderator) bound to the `featured-cleanup` Lambda (row + S3 objects + CloudFront invalidation); the model has `.disableOperations(['delete'])` so raw deletes cannot orphan S3 objects / CDN entries. Deactivate alone does not remove files from the CDN.
- Captured: seed (sandbox only) via pre-resized placeholder images deployed into the sandbox bucket plus seed rows.

## Open flags (pending input)
- Tests: user chose "Lambda tests too" (single-select); unclear if Vitest for logic (credit-link resolution, Instagram normalisation) is wanted; Lambda test needs a runner anyway -> decide runner at plan time.
- EXIF kept (GPS data public) -> user's accepted risk; revisit if photographers object.
- Reconciliation note: storage rules today only grant Admin write/delete on `public/*`; Moderator needs explicit write/delete on `featured/originals/*` (and `featured/resized/*` for delete cleanup). Home-page resolve of member Profile data uses the public API key (Profile read). 
- Seed placeholder images: need royalty-free images + must never be real people.
