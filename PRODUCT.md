# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Primary: hobbyist cosplayers mid-build, sourcing materials. They are looking for the right store for wigs, lenses, fabrics or specialised tools, and weighing price range, shipping time and where the store ships from.
- Secondary: cosplayers solving a crafting problem through tips and guides, and community members following news and featured cosplayers.
- Audience is international. Interface is available in English and Dutch (`src/locales/`), but user-written content must be English so the whole community can read it.
- Roles: guests (read-only), signed-in members, Moderators (manage news and featured photos), Admins (full admin area).

## Product Purpose

A centralised hub for cosplayers: tools, materials and community knowledge in one place. Success is a cosplayer finding a trustworthy store or a working technique quickly, then contributing back (votes, comments, new stores, new tips).

## Positioning

Two co-equal pillars that a generic forum or hashtag cannot offer:

- A structured, community-vetted store database: filterable by tags, price range, shipping time and ship-from region, with member votes, comments and favourites.
- Craft knowledge in one place: tips carrying time, budget and skill-level metadata, written by cosplayers.

News and featured cosplayers are community glue around those two pillars.

## Operating Context

- Members sign up (username, email, password, nickname, pronouns, optional avatar) or use social login (Google, Outlook).
- Stores and tips are added through multi-step wizards; descriptions and comments are markdown.
- Moderators and Admins work in an `/admin` area (news, featured photos, tags, users).
- Featured cosplayer photos are uploaded by staff; consent from featured people is handled offline by an admin, not in-app.
- The home page shows the latest news, stores and tips to everybody. Guests get a hero and an invitation to join on top of that; members a greeting, shortcuts and the latest comments.
- Navigation is a top bar on desktop (from Vuetify's `lg` breakpoint, 1145px); below that it is a hamburger with an overlay drawer.

## Capabilities and Constraints

- Modules: Stores, Tips & Tricks, News, Featured, Comments, Users & Security. Feature set is defined in code under `src/modules/`.
- Stack: Vue 3, Vuetify 4, Tailwind CSS 4, AWS Amplify Gen 2 backend. Fixed constraints, not open for replacement.
- Light and dark themes both ship and must stay in step.
- Featured carousel rotates automatically and must pause on hover or focus, offer a visible pause control, and not autoplay under reduced motion.
- Undecided: whether the product stays a Dutch-run community site or grows a wider public brand beyond its current audience.

## Brand Commitments

- Name: "Cosplay Resources" (app title), "CosplayResources" in code and design docs.
- Existing identity is a warm, handmade craft-workbench world, recorded in DESIGN.md. Treat it as the incumbent system, not a fixed commitment unless the user says so.
- Mascot or character asset: `public/gale.png` ("Gale"). Purpose not confirmed; do not repurpose it without asking.

## Evidence on Hand

- A running app with real modules, locale strings and Playwright mock e2e data, but no confirmed real-user metrics, testimonials, press or store counts. Do not fabricate any.
- Internal docs: `UX_REVIEW.md` (full-site UX and accessibility audit), `brainstorms/` (discovery notes per feature), `DESIGN.md`.
- Featured photos are real community images only once an admin uploads them; seeded sandbox entries are placeholders.

## Product Principles

- Sourcing first: the fastest path from "I need X" to a vetted store is the product's backbone.
- Community judgment over editorial claims: votes, comments and member credit carry the trust.
- Content stays legible to everyone: English user content, accessible interaction, nothing hidden behind motion.
- Contributing should feel as easy as browsing: add flows lead with the smallest step.
- Credit people properly: cosplayers and photographers are named and linked wherever their work appears.

## Accessibility & Inclusion

- Target WCAG AA. A prior axe-core audit exists in `UX_REVIEW.md`; its findings are the known baseline.
- Keyboard operability and visible focus on all interactive elements; icon-only buttons carry accessible names.
- Respect `prefers-reduced-motion`; both light and dark themes must meet contrast.
- Pronouns are a mandatory profile field; the product assumes a diverse, inclusive cosplay community.
