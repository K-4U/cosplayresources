import type {MigrationContext} from 'ddb-migration-tools';
import {createDynamo, ID_MISSING, isConditionFailed, type Item} from '../../shared/dynamo';
import {migrationMark} from '../../shared/migrated';
import {updateRows} from '../update-rows';

export const description = 'tip tags by craft: new categories and tags, color from the tag to its category';

/** id, name, slug, color. The order is the sort order. */
const CATEGORIES = [
  ['tiptagcat-fabric-sewing', 'Kleding', 'kleding', '#43A047'],
  ['tiptagcat-armor-props', 'Armor', 'armor', '#F57C00'],
  ['tiptagcat-props', 'Props', 'props', '#1E88E5'],
  ['tiptagcat-wigs-styling', 'Pruiken', 'pruiken', '#D81B60'],
  ['tiptagcat-makeup-sfx', 'Grime', 'grime', '#8E24AA'],
  ['tiptagcat-con-prep', 'Conventies', 'conventies', '#00897B'],
  ['tiptagcat-maintenance', 'Onderhoud', 'onderhoud', '#8D6E63'],
  ['tiptagcat-photo-posing', 'Fotograferen', 'fotograferen', '#5C6BC0'],
] as const;

/** id, name, slug, category id. Every tag that existed keeps its id, so the tips that use it keep a valid tag. */
const TAGS = [
  ['tiptag-patterns', 'Patronen', 'patronen', 'tiptagcat-fabric-sewing'],
  ['tiptag-sewing', 'Naaien', 'naaien', 'tiptagcat-fabric-sewing'],
  ['tiptag-clothing-hand-sewing', 'Handnaaien', 'handnaaien', 'tiptagcat-fabric-sewing'],
  ['tiptag-clothing-embroidery', 'Borduren', 'borduren', 'tiptagcat-fabric-sewing'],
  ['tiptag-tailoring', 'Tailoring', 'tailoring', 'tiptagcat-fabric-sewing'],
  ['tiptag-clothing-leather', 'Leer', 'leer', 'tiptagcat-fabric-sewing'],
  ['tiptag-finishing', 'Afwerking', 'afwerking', 'tiptagcat-fabric-sewing'],
  ['tiptag-armor-patterns', 'Patronen', 'patronen', 'tiptagcat-armor-props'],
  ['tiptag-foam', 'Foam', 'foam', 'tiptagcat-armor-props'],
  ['tiptag-armor-leather', 'Leer', 'leer', 'tiptagcat-armor-props'],
  ['tiptag-armor-3d-models', '3D-modellen', '3d-modellen', 'tiptagcat-armor-props'],
  ['tiptag-3d-printing', '3D-printen', '3d-printen', 'tiptagcat-armor-props'],
  ['tiptag-electronics', 'Elektronica', 'elektronica', 'tiptagcat-armor-props'],
  ['tiptag-painting', 'Schilderen', 'schilderen', 'tiptagcat-armor-props'],
  ['tiptag-weathering', 'Weathering', 'weathering', 'tiptagcat-armor-props'],
  ['tiptag-armor-finishing', 'Afwerking', 'afwerking', 'tiptagcat-armor-props'],
  ['tiptag-props-foam', 'Foam', 'foam', 'tiptagcat-props'],
  ['tiptag-props-3d-models', '3D-modellen', '3d-modellen', 'tiptagcat-props'],
  ['tiptag-props-3d-printing', '3D-printen', '3d-printen', 'tiptagcat-props'],
  ['tiptag-props-electronics', 'Elektronica', 'elektronica', 'tiptagcat-props'],
  ['tiptag-code', 'Code', 'code', 'tiptagcat-props'],
  ['tiptag-props-painting', 'Schilderen', 'schilderen', 'tiptagcat-props'],
  ['tiptag-props-weathering', 'Weathering', 'weathering', 'tiptagcat-props'],
  ['tiptag-props-finishing', 'Afwerking', 'afwerking', 'tiptagcat-props'],
  ['tiptag-wigs', 'Styling', 'styling', 'tiptagcat-wigs-styling'],
  ['tiptag-wigs-finishing', 'Afwerking', 'afwerking', 'tiptagcat-wigs-styling'],
  ['tiptag-makeup', 'Make-up', 'make-up', 'tiptagcat-makeup-sfx'],
  ['tiptag-sfx', 'SFX', 'sfx', 'tiptagcat-makeup-sfx'],
  ['tiptag-con-survival', 'Con-survival', 'con-survival', 'tiptagcat-con-prep'],
  ['tiptag-transport', 'Vervoer', 'vervoer', 'tiptagcat-con-prep'],
  ['tiptag-cosplay-repair', 'Cosplayreparatie', 'cosplayreparatie', 'tiptagcat-maintenance'],
  ['tiptag-storage', 'Opbergen', 'opbergen', 'tiptagcat-maintenance'],
  ['tiptag-photography', 'Camera', 'camera', 'tiptagcat-photo-posing'],
  ['tiptag-photo-light', 'Licht', 'licht', 'tiptagcat-photo-posing'],
  ['tiptag-posing', 'Poseren', 'poseren', 'tiptagcat-photo-posing'],
] as const;

/** Afwerking & verf: its tags moved to the crafts. */
const REMOVED_CATEGORY = 'tiptagcat-finishing-paint';

export async function up(ctx: MigrationContext): Promise<void> {
  const categories = new Map<string, Item>(CATEGORIES.map(([id, name, slug, color], index) => [id, {name, slug, color, sortOrder: index + 1}]));
  const tags = new Map<string, Item>(TAGS.map(([id, name, slug, categoryId]) => [id, {name, slug, categoryId}]));

  await addMissing(ctx, 'TipTagCategory', categories);
  await addMissing(ctx, 'TipTag', tags);

  await updateRows(ctx, 'TipTagCategory', row => categories.has(row.id) ? {set: categories.get(row.id), remove: ['deletedAt']} : undefined);
  await updateRows(ctx, 'TipTag', row => {
    if (tags.has(row.id)) return {set: tags.get(row.id), remove: ['color', 'deletedAt']};
    // A tag somebody made. In the removed category it would vanish from every list: uncategorized, an admin gives it a place.
    return {remove: row.categoryId === REMOVED_CATEGORY ? ['color', 'categoryId'] : ['color']};
  });
  // Last: a run that fails before this point leaves every tag in a category that still exists.
  await updateRows(ctx, 'TipTagCategory', row =>
    row.id === REMOVED_CATEGORY && !row.deletedAt ? {set: {deletedAt: new Date().toISOString()}} : undefined);
}

async function addMissing(ctx: MigrationContext, model: string, rows: Map<string, Item>) {
  const dynamo = createDynamo(ctx.ddb);
  const table = ctx.tableName(model);
  for (const [id, fields] of rows) {
    ctx.throwIfStopped();
    if (await dynamo.get(table, {id})) continue;
    if (ctx.dryRun) {
      ctx.logger.info(`would create ${model} ${id}`);
      continue;
    }
    const now = new Date().toISOString();
    try {
      await dynamo.put(table, {id, __typename: model, ...fields, createdAt: now, updatedAt: now, ...migrationMark()}, {condition: ID_MISSING});
    } catch (error) {
      if (!isConditionFailed(error)) throw error;
    }
  }
}

export async function down(): Promise<void> {
  throw new Error('down() not implemented');
}
