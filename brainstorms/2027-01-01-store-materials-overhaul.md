# Store materials overhaul: Brainstorm / Discovery Notes
Date: 2027-01-01 · Goal: give the store materials (StoreTag) the same overhaul as the tip tags: better categories, one color per category

Nothing gets built until the user says so.

## Summary / key decisions
1. One color per category, replacing the color per material (from the request).
2. Starting point: the same rules as the tip tags (see `2027-01-01-tip-tags-same-name-per-category.md`):
   - a name appears once per category, and a material can't have its category's name
   - one name covers one subject, so no "X & Y"
   - names are Dutch only
   - old categories and materials are removed and stores remapped with a data migration
3. Categories follow the kind of product, not what you make: every material appears once. See the final list (Q11).
4. A store sells several kinds of materials, and its tags show that. So group by what a visitor is looking for, not by type of shop.
5. Gereedschap and Elektronica are two categories with precise materials, so visitors can filter on them. Existing stores with the broad material have to be refined by hand.
6. Other materials are precise only where it helps: Naaibenodigdheden and Verf are split; Stoffen and Pruiken stay broad. 7 categories, 30 materials with Resin and Leer (Q11).
7. Chips show only the material's name; the category color shows the category. A material's name therefore stays unique across all categories.
8. A store card in the list shows five materials, then "+N"; the store page shows all of them.
9. The picker in the store editor stays flat: the 12 most used plus search.
10. A new material added by a user gets no category (as now): its chip stays neutral and it sits under "Uncategorized" until an admin sorts it. So the category stays optional for stores, unlike tips.
11. There are live stores. A store with a split material gets all of its replacements; wrong ones are corrected by hand:
   - Gereedschap -> Handgereedschap, Elektrisch gereedschap, Snijgereedschap
   - Elektronica -> Verlichting, Microcontrollers, Batterijen
   - Naaibenodigdheden -> Garen, Ritsen, Knopen
   - Verf -> Acrylverf, Spuitverf, Primer, Vernis
   - Vinyl & kunstleer -> Vinyl, Kunstleer
   - Renamed only (same id, stores untouched): Nozzles voor 3D-printers -> Nozzles, EVA-foam op rol -> EVA-foam, Lijm & kleefstoffen -> Lijm, Airbrushbenodigdheden -> Airbrush
   - The same replacements go into saved drafts and MaterialMapping.
12. Category colors match related tip categories: Textiel #43A047 (Kleding), Bouwmateriaal #F57C00 (Armor), 3D-printen #1E88E5 (Props), Afwerking #D81B60 (Pruiken), Gereedschap #8D6E63 (Onderhoud), Elektronica #00897B (Conventies), Uiterlijk #8E24AA (Grime).
13. Everything in one release, as with tips. Accepted by the user: during the deploy, and in tabs opened before it until a refresh, store materials may fail to load because the old site still asks for `StoreTag.color`.

### Final list (7 categories, 30 materials)
- Textiel: Stoffen, Vinyl, Leer, Kunstleer, Patronen, Garen, Ritsen, Knopen
- Bouwmateriaal: EVA-foam, Foam clay, Worbla, Lijm
- 3D-printen: 3D-printers, Filament, Resin, Nozzles
- Afwerking: Acrylverf, Spuitverf, Airbrush, Primer, Vernis
- Gereedschap: Handgereedschap, Elektrisch gereedschap, Snijgereedschap
- Elektronica: Verlichting, Microcontrollers, Batterijen
- Uiterlijk: Pruiken, Lenzen, SFX-make-up

Leer and Resin are new: no store has them until somebody ticks them.

## Q&A log
### Q1: grouping
- Asked: by kind of product, the same categories as the tips, or keep the 7 with single names?
- Captured: by kind of product. Exact materials still to be fine-tuned.

### Q2: Techniek (Gereedschap + Elektronica)
- Asked: split it, keep it, or move Gereedschap to Bouwmateriaal? Argued from "a different kind of shop".
- Captured: "Yeah but a store sells multiple kind of materials, that's what the tags here show." The argument was wrong; the split itself is not answered yet.

### Q3: how precise
- Asked: keep both broad under Techniek, make both precise, or only Elektronica?
- Captured: make them precise (two categories).

### Q4: the other broad materials
- Asked: split only where it helps, split everything, or leave them broad?
- Captured: only where it helps.

### Q5: chip text
- Asked: only the name, or the category in front as with tips?
- Captured: only the name.

### Q6: chips on a card
- Asked: five then +N, three then +N, or all?
- Captured: five, then +N.

### Q7: picker
- Asked: grouped by category, or flat as now?
- Captured: flat, as it is now.

### Q8: new materials
- Asked: pick a category, no category and an admin sorts, or only admins add?
- Captured: no category, an admin sorts.

### Q9: live stores and split materials
- Asked: no live stores, tick all replacements, or keep the broad material until an admin refines?
- Captured: yes, there are live stores; tick all of them.

### Q10: colors
- Asked: match related tip categories, or keep the current look?
- Captured: match related tips.

### Q11: final list
- Asked: with 3D-printers, also add Resin and Leer, or the short name Printers?
- Captured: also add Resin and Leer (keeps the name 3D-printers).

### Q12: release
- Asked: one release with the old color field cleaned up later, or everything in one?
- Captured: everything in one.

## Final plan (not built)
1. Schema: `color` moves from StoreTag to StoreTagCategory. No keys, indexes or model names change.
2. New migration (the tip one is already applied on the sandbox, so it stays as it is):
   - Add or update the 7 categories with their color, and the 30 materials. Renamed materials keep their id.
   - A material a user already added under one of the new names (e.g. Resin) is reused, not duplicated.
   - Replace split materials with all their replacements in stores, saved drafts, open suggestions and MaterialMapping.
   - Remove `color` from all materials; mark the old categories and split materials as deleted, last.
   - Materials added by users stay; those in a category that disappears become uncategorized.
3. Seed files: the same 7 categories and 30 materials.
4. Display: chips and filter checkboxes take the category color, only the name on the chip; uncategorized stays neutral. Five chips then "+N" on store cards. "Select all" checkboxes get the category color too.
5. Admin editor: color per category instead of per material, as for tips. Category stays optional. Name check for stores covers all categories, because chips show only the name (follows from decision 7).
6. Unchanged: the flat picker, and who may add materials.
7. Mock data, tests, backend and design instructions, then port to the rewrite branch once committed.

## Open flags (pending input)
- None

## Context gathered
- Now 7 categories, 18 materials, every material in one category:
  - 3D-printen & hardware: 3D-printers, Filament, Nozzles voor 3D-printers
  - Stoffen & materialen: Stoffen, Patronen, Vinyl & kunstleer
  - Gereedschap & apparatuur: Naaibenodigdheden, Gereedschap
  - Pruiken & styling: Pruiken, Lenzen, SFX-make-up
  - Materialen voor props & armor: EVA-foam op rol, Foam clay, Worbla, Lijm & kleefstoffen
  - Afwerking & verf: Airbrushbenodigdheden, Verf
  - Elektronica & verlichting: Elektronica
- All 7 category names and 2 materials (Vinyl & kunstleer, Lijm & kleefstoffen) cover two subjects.
- `color` is on StoreTag, not on StoreTagCategory; `categoryId` is optional.
- Any signed-in user can add a material from the store editor; it gets no category.
- `MaterialMapping` links the materials typed in tips to store materials, so a removed or split material touches it too.
- Unlike tips, there are live stores (Q9).
