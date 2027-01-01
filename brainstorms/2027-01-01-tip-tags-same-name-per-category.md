# Tip tags: same name under several categories: Brainstorm / Discovery Notes
Date: 2027-01-01 · Goal: Overhaul the tip tags so the same name (e.g. "Afwerking") can exist under several categories, as separate tags.

## Summary / key decisions
(running synthesis, updated as you go)
- Starting request (user): "right now we have the afwerking tag, and it's under one category. But i also would like it to be able to be under a different category, but have it be a different tag."
1. Scope: redo the whole tip tag list (categories and tags), not only allow a duplicate name.
2. (Replaced by 20) A category is a step in the process (Ontwerpen, Maken, Afwerken, ...); the craft becomes the tag, so craft names (Naaien, Foam, Pruiken, ...) repeat across categories as separate tags.
3. A category never contains a tag with the category's own name (read as: no "Opbergen" tag in a category called "Opbergen" or "Onderhoud & opbergen"). The same tag name in two different categories is still fine.
4. "Dragen & bewaren" becomes two categories: Conventies (Con-survival, Vervoer) and Onderhoud (Cosplayreparatie, Opbergen).
5. Make-up and SFX keep their own category. Name: Grime.
6. Tip tags always show their category in front, e.g. "Kleding: Borduren", on tip cards, the tip page and active filter chips.
7. (Replaced by 22) The tip tag picker shows all tags grouped under category headings, with search on top. The store picker stays flat.
8. An author who adds a missing tag picks its category; any signed-in user can still add tags. New tip tags therefore always have a category.
9. Two name rules, enforced in the forms only (tip picker and admin editor, ignoring capitals): a name appears once per category, and a tag can't have its category's name. No server-side check; an admin cleans up the rare race.
10. Stores: only the two name rules apply (shared admin editor). Required category, category in front and the grouped picker are for tips only.
11. One tag covers one subject: no combined tags such as "Camera & licht".
12. Color belongs to the tip category, not the tag: all tags in a category share one color. Stores keep a color per tag.
13. Category and tag names stay Dutch only, also on the English site. No translations.
14. Old categories and tags are removed, and tips remapped, with the data migrations from commit d86286b (`amplify/modules/generic/migrations/`). See the final plan.
15. The tag merge from the 2026-11-20 brainstorm (never built, open in todo.md) becomes part of this overhaul: a tag in use can only be deleted after its tips move to another tag.
16. Merge scope, for tips and stores, Admins only: merge, force delete (strip the tag from everything), usage counts in the dialogs, and audit log entries for merging, renaming, deleting and adding tags. Runs on the server; also updates tag ids in saved drafts and, for store tags, MaterialMapping.
17. Not now, stays in todo.md: Moderator access, the `createTag` Lambda and creating tags only on save.
18. Moving or renaming a tag onto a name that already exists in that category opens the merge dialog with both tags filled in; cancel changes nothing.
19. Tip cards in the list show three tags and then "+N"; the tip page shows all of them.

20. Categories follow what you make or do (Kleding, Armor, Props, Pruiken, ...), not steps (replaces decision 2). Sub-crafts such as Borduren and Handnaaien are tags, no third level.
21. A general tip that fits both Armor and Props gets both tags; the card shows both chips.
22. Tip tag picker, tag first: the author picks a name from one list without duplicates (24 names). If the name exists in more than one category, the picker asks which ones it is for (several allowed, or all). A name with one category is selected right away. Data model unchanged: each category still has its own tag. The store picker stays flat.
23. "All" saves the tag of every category that has that name, so every filter finds the tip. Exception to decision 6: when a tip has all of them, it shows one chip with only the name ("Afwerking"). A name that exists in one category still shows its category.
24. Only admins add an existing name to another category (e.g. Elektronica to Armor). Authors can still add a completely new name and pick its category (narrows decision 8). Checked in the forms only, like the name rules.

26. The question boxes under the picker go ("What is it for?"). A picked chip unfolds in the list and shows its categories as segments; the picked ones are filled with their category color, the rest stays neutral. The list shows the most used names, then "+N". Chosen over chips with a menu and over one line per tag (UX agent and Impeccable both preferred the menu).
27. Picking a name selects by itself the categories the tip already has (e.g. 3D-printen for Armor, then Foam gets Armor). Later picks never change tags that already have a category.
28. When the tip already has several categories that fit, the new name gets all of them (Kleding and Armor known: Afwerking gets both).
29. When no category fits yet, the name unfolds with nothing selected and the author chooses. Publishing, and Next in the wizard, wait until that is done and point at the tag; drafts still save.

### Final tag list (8 categories, 35 tags, 24 different names)
- Kleding: Patronen, Naaien, Handnaaien, Borduren, Tailoring, Leer, Afwerking
- Armor: Patronen, Foam, Leer, 3D-modellen, 3D-printen, Elektronica, Schilderen, Weathering, Afwerking
- Props: Foam, 3D-modellen, 3D-printen, Elektronica, Code, Schilderen, Weathering, Afwerking
- Pruiken: Styling, Afwerking
- Grime: Make-up, SFX
- Conventies: Con-survival, Vervoer
- Onderhoud: Cosplayreparatie, Opbergen
- Fotograferen: Camera, Licht, Poseren

Same name more than once: Afwerking (4x); Patronen and Leer (Kleding, Armor); Foam, 3D-modellen, 3D-printen, Elektronica, Schilderen and Weathering (Armor, Props).

## Context gathered from codebase (before asking questions)
- `TipTag` has one optional `categoryId`; tips store `tagIds`, so filtering goes by id, not by name.
- The seed-data Lambda only creates and updates rows by id. Rows dropped from the seed files stay in the tables, so old categories and tags do not disappear by themselves. No tips are seeded.
- No uniqueness check on name or slug in the schema, `useCreateTag` or `TagTreeEditor`: an admin can already add a second "Afwerking" under another category.
- Seed: one "Afwerking" (`tiptag-finishing`), in category "Afwerking & verf". 7 categories, 19 tags.
- Tags created by users from the tip editor get no category (Uncategorized).
- `TagTreeEditor` and `TagPicker` are shared with the store tags.
- Earlier brainstorm 2026-11-20 planned: one tag per slug, duplicates reused, rename collisions blocked. That conflicts with this request.

## Q&A log
### Q1 - Goal of the overhaul
- Asked: same name with a clear UI, redo the whole tag list, or only add the second tag?
- Captured: "Redo the whole tag list": also rethink which categories and tags exist, e.g. each craft gets its own set.
- Flags: how the UI tells same-named tags apart still has to be decided.

### Q2 - What a category stands for
- Asked: craft or topic, keep the current mix, or step in the process?
- Captured: "I like C, the step the process. But unsure if Dragen & Bewaren should be one category, maybe two?"
- Proposal shown: Ontwerpen (Patronen, 3D-modellen) / Maken (Naaien, Foam, 3D-printen, Pruiken, Elektronica) / Afwerken (Naaien, Foam, 3D-printen, Pruiken, Schilderen, Weathering) / Dragen & bewaren (Con-survival, Cosplayreparatie, Opbergen, Vervoer) / Fotograferen (Fotografie, Poseren). The exact tags are not confirmed yet.
- Consequence: "Afwerking" is then a category (Afwerken), not a repeated tag.
- Flags: split of Dragen & bewaren (Q3). The proposal left out Make-up, SFX, Tailoring and Code: they still need a place.

### Q3 - Splitting Dragen & bewaren
- Asked: two categories (con / care), repairs at the con, repairs in both, or keep one?
- Captured: no split chosen yet. "Thing is, i don't want a category have a tag with the exact same name."
- Interpretation (told to the user, not yet confirmed): the rule is about a category and its own tag. The proposed names broke it (Onderhoud & opbergen > Opbergen, Opbergen & vervoer > Opbergen + Vervoer). Asked again with other names as Q4.

### Q4 - Split, with names that follow the rule
- Asked: Conventies + Onderhoud, the same with repairs in both, or one category "Gebruik"?
- Captured: Conventies (Con-survival, Vervoer) + Onderhoud (Cosplayreparatie, Opbergen). The user picked this without correcting the reading of the name rule, so decision 3 stands.

### Q5 - Place of Make-up and SFX
- Asked: under Maken, split over Maken and Afwerken, or their own category?
- Captured: own category. The name "Gezicht & huid" was the example in the option, not separately confirmed.

### Q6 - Telling same-named tags apart
- Asked: category only on double names, always show the category, or unique tag names?
- Captured: always show the category.

### Q7 - Picking tags in the tip editor
- Asked: grouped by category, flat with category names, or category first and then tags?
- Captured: grouped by category.

### Q8 - Adding a tag that does not exist yet
- Asked: author picks the category, no category until an admin sorts it, or only admins add tags?
- Captured: author picks the category.

### Q9 - Enforcing the name rules
- Asked: in the forms, forms and server, or not enforced?
- Captured: in the forms. For tips this replaces the slug-based dedupe planned on 2026-11-20 (not built: no createTag mutation in amplify/).

### Q10 - Store tags
- Asked: name rules for both, everything for both, or tips only?
- Captured: name rules for both.

### Q11 - Final tag list
- Asked: Camera & licht instead of Fotografie, keep Fotografie, or a shorter list?
- Captured: no list chosen. "No tags that do two things."
- Interpretation (told to the user, not yet confirmed): a tag must not combine two subjects, like "Camera & licht". Asked again as Q12.

### Q12 - Final tag list, one subject per tag
- Asked: Camera and Licht with category Grime, keep Fotografie, or Camera and Licht with the old category name?
- Captured: Camera and Licht as separate tags, category Grime. The user did not correct the reading of Q11, so decision 11 stands.

### Q13 - Colors
- Asked: one color per category, keep color per tag, or no colors for tip tags?
- Captured: one color per category.

### Q14 - Language of the names
- Asked: translate categories only, Dutch only, or translate both?
- Captured: Dutch only.

### Q15 - How old categories and tags disappear
- Asked: delete by hand in the admin editor, or let the seed hide them?
- Captured: "I will research into another session something we can use for data migration. For now, let's assume an answer was given there"
- Flags: outcome of that research -> user (separate session).

### Q16 - Deleting a tag that tips still use
- Asked: warn with a count, block and offer merge, or leave as is?
- Captured: no choice yet. "Don't we have the merge already? Please check the code"
- Checked: no tag merge in main, in any local or remote branch, or in the worktrees. It is only an open item in `todo.md` (`mergeTags`, `deleteTagForce`, `tagUsage`) and the 2026-11-20 brainstorm.
- Correction: the question said a tag is deleted without asking. There is a generic confirmation; it does not say whether or how many tips use the tag. Asked again as Q17.

### Q17 - Deleting a tag that is in use, asked again
- Asked: show a count now and merge later, build the merge now, or leave as is?
- Captured: build the merge now.
- Flags: how much of the November design comes along (stores, force delete, Moderator access, audit, per-field choices).

### Q18 - Scope of the merge
- Asked: core for tips and stores (Admins only), the full November plan, or tips only and merge only?
- Captured: no choice yet. "Please fully talk to me about the full november plan, because i have no idea what it entails"
- Next: November plan explained in chat; ask again after that.
- Gaps found: the November plan predates drafts, so a merge must also update tag ids inside saved drafts. Tags are no longer hard-deleted (`deletedAt`), so "delete the source" means marking it deleted.

### Q19 - Scope of the merge, after the explanation
- Asked: parts 1 and 2 (merge, delete, counts, log), everything, or only part 1?
- Captured: parts 1 and 2, for tips and stores, Admins only. The rest stays in todo.md.

### Q20 - Moving a tag onto an existing name
- Asked: offer to merge, or block with a message?
- Captured: offer to merge, also when renaming.

### Q21 - Number of chips on a tip card
- Asked: three and then +N, show all, or group by category?
- Captured: three, then +N.

### Q22 - Steps or crafts as categories (revisits Q2)
- Raised by the user: "i'm unsure if this is how i want them. Another idea that was given to me was to do categories of crafts?"
- Craft version proposed:
  - Kleding: Patronen, Naaien, Tailoring, Afwerking
  - Armor & props: Foam, 3D-modellen, 3D-printen, Elektronica, Code, Schilderen, Weathering, Afwerking
  - Pruiken: Styling (new), Afwerking
  - Grime, Conventies, Onderhoud, Fotograferen: same as in the step version
- Captured: "I like crafts. But i still hate the Armor AND Props part. Also, what if we have sub-crafts? Like leatherworking? Or hand-sewing? Borduren?"

### Q23 - Armor & props, and sub-crafts
- Proposal: sub-crafts are tags under their craft (e.g. "Naaien: Borduren"), no third level. Armor & props is a thing you make, not a craft, so split it.
- Asked: by technique, by what you make, or one category "Bouwen"?
- Captured: by what you make. Armor and Props become two categories next to Kleding.
- Known downside: a general foam or 3D-printing tip fits both Armor and Props.

### Q24 - General tips that fit Armor and Props
- Asked: tag both, add a category Materialen, or merge the chips on the card?
- Captured: tag both.

### Q25 - Picking tags, turned around (revisits Q7)
- Raised by the user: "rather than selecting a category first (when editing), the author gets the option to refine a selected tag. For example: They select "Afwerking", and get the question: "Is this for Kleding, armor, props, pruiken or all?""
- Captured: tag first, then refine. Replaces the grouped picker.
- Flags: what "all" stores and shows (Q26).

### Q26 - What "all" stores and shows
- Asked: one chip with only the name, four separate chips, or no "all" option?
- Captured: one chip with only the name.
- Edge case: if a category later gets the same name, older tips no longer have "all" and show separate chips again.

### Q27 - Using an existing tag for a category that does not have it
- Asked: via "Other category", always ask for all categories, or only admins?
- Captured: only admins. Authors can still add completely new tags.

### Q28 - Gaps under Armor
- Asked: add Patronen and Elektronica to Armor, one of them, or neither?
- Captured: add both.

## Final plan (2027-01-01, not approved yet; replaces the earlier assumptions and checklist)
Based on `amplify/modules/generic/migrations/README.md` (commit d86286b). `CLAUDE.md` now says production is live: old data is migrated.

**Decision 25: everything in one release**, a deliberate exception to the README's two deploys. Accepted by the user: until the new site is live, and in tabs opened before it until they are refreshed, tip tags may fail to load because the old site still asks for `TipTag.color`.

### Before the deploy
- User: push the migration commit, deploy once, give the Amplify service role table access (`DEPLOYMENT.md`, "Data migrations").

### The release
1. Schema: `color` moves from TipTag to TipTagCategory (removed from TipTag in this same release), `lastModifiedBy` on the four tag/category models, so the existing audit stream logs adding, renaming and deleting. No keys, indexes or model names. Check in the synth that no table is replaced.
2. One migration:
   - All 19 existing tags keep their id, so a tip saved from an old tab keeps a valid tag (at worst in one category instead of several).
   - Pruiken becomes Pruiken: Styling, Fotografie becomes Fotograferen: Camera, Afwerking becomes Kleding: Afwerking; Foam, 3D-printen, Elektronica, Schilderen and Weathering become the Armor version. The other 11 keep their name; some move to another category.
   - Create the other 16 tags and the categories Props and Onderhoud. Rename the other categories, keeping their ids. New rows need `...migrationMark()` and a `ctx.dryRun` check.
   - Tips and drafts are not touched: the user says there are no live tips yet (2027-01-01). A tip or draft made before the deploy keeps a valid tag, because the ids stay; it only misses the extra categories.
   - Remove `color` from the tip tag rows. Mark the category Afwerking & verf as deleted, last.
   - Unknown tags still in Afwerking & verf lose their `categoryId`; otherwise they vanish from every list together with that category.
   - Tags without a known category are not guessed: the admin editor shows "Uncategorized" for tips only while such tags exist, and an admin sorts them.
3. Seed files `TipTag.json` and `TipTagCategory.json`: same list and ids as the migration.
4. Tip editor and wizard: one list of names, question for names with several categories (several or all), new name = exactly one category, name rules in the form.
5. Display: "Category: Tag" in the category color; only the name when a tip has every category of it. Three chips and "+N" on list cards, all on the tip page. Also filter chips, related tips, overview and wizard summary. The filter stays grouped by category. Its heading on the tips page is "Topics" / "Onderwerpen" (stores: "Materials" / "Materialen").
6. Admin editor: category required and color per category for tips; name rules for tips and stores; "Merge into..."; merge offer on a name clash; delete dialog with the usage count.
7. Server, Admins only, StoreTag and TipTag: `mergeTags`, `deleteTagForce`, `tagUsage`. They update Store/Tip `tagIds`, `Draft.payload`, open store `Suggestion` rows, and `MaterialMapping` for store tags. Safe to repeat: the tag is marked deleted last. Each changed store or tip gets its own AuditLog row in the same transaction, otherwise the audit stream names the last editor as the actor.
   - The surviving tag keeps its name, category and color. Old filter links to a merged tag stop matching.
8. Tests: unit (migration run twice, name rules, merge), schema auth, e2e mock and e2e. Lambda README with IAM table, seed-data and audit READMEs, `todo.md`, i18n in nl + en.
9. After the commit: `rest-sync` to the rewrite branch.

## Open flags (pending input)
- Old tag Pruiken -> Styling and Fotografie -> Camera: a guess -> user
