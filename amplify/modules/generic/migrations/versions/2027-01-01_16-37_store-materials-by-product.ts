import type {MigrationContext} from 'ddb-migration-tools';
import {createDynamo, ID_MISSING, isConditionFailed, type Item} from '../../shared/dynamo';
import {migrationMark} from '../../shared/migrated';
import {updateRows} from '../update-rows';

export const description = 'store materials by product: new categories and materials, color from the material to its category';

/** id, name, slug, color. The order is the sort order. Every category that existed keeps its id under its new name. */
const CATEGORIES = [
  ['storetagcat-fabric-materials', 'Textiel', 'textiel', '#43A047'],
  ['storetagcat-props-armor-supplies', 'Bouwmateriaal', 'bouwmateriaal', '#F57C00'],
  ['storetagcat-3d-printing-hardware', '3D-printen', '3d-printen', '#1E88E5'],
  ['storetagcat-finishing-paint-supplies', 'Afwerking', 'afwerking', '#D81B60'],
  ['storetagcat-tools-equipment', 'Gereedschap', 'gereedschap', '#8D6E63'],
  ['storetagcat-electronics-lighting', 'Elektronica', 'elektronica', '#00897B'],
  ['storetagcat-wigs-styling', 'Uiterlijk', 'uiterlijk', '#8E24AA'],
] as const;

/** id, name, slug, category id. */
const MATERIALS = [
  ['storetag-fabric', 'Stoffen', 'stoffen', 'storetagcat-fabric-materials'],
  ['storetag-vinyl', 'Vinyl', 'vinyl', 'storetagcat-fabric-materials'],
  ['storetag-leather', 'Leer', 'leer', 'storetagcat-fabric-materials'],
  ['storetag-pleather', 'Kunstleer', 'kunstleer', 'storetagcat-fabric-materials'],
  ['storetag-patterns', 'Patronen', 'patronen', 'storetagcat-fabric-materials'],
  ['storetag-thread', 'Garen', 'garen', 'storetagcat-fabric-materials'],
  ['storetag-zippers', 'Ritsen', 'ritsen', 'storetagcat-fabric-materials'],
  ['storetag-buttons', 'Knopen', 'knopen', 'storetagcat-fabric-materials'],
  ['storetag-eva-foam-rolls', 'EVA-foam', 'eva-foam', 'storetagcat-props-armor-supplies'],
  ['storetag-foam-clay', 'Foam clay', 'foam-clay', 'storetagcat-props-armor-supplies'],
  ['storetag-worbla', 'Worbla', 'worbla', 'storetagcat-props-armor-supplies'],
  ['storetag-glues-adhesives', 'Lijm', 'lijm', 'storetagcat-props-armor-supplies'],
  ['storetag-3d-printers', '3D-printers', '3d-printers', 'storetagcat-3d-printing-hardware'],
  ['storetag-filament', 'Filament', 'filament', 'storetagcat-3d-printing-hardware'],
  ['storetag-resin', 'Resin', 'resin', 'storetagcat-3d-printing-hardware'],
  ['storetag-3d-printer-nozzles', 'Nozzles', 'nozzles', 'storetagcat-3d-printing-hardware'],
  ['storetag-acrylic-paint', 'Acrylverf', 'acrylverf', 'storetagcat-finishing-paint-supplies'],
  ['storetag-spray-paint', 'Spuitverf', 'spuitverf', 'storetagcat-finishing-paint-supplies'],
  ['storetag-airbrush-supplies', 'Airbrush', 'airbrush', 'storetagcat-finishing-paint-supplies'],
  ['storetag-primer', 'Primer', 'primer', 'storetagcat-finishing-paint-supplies'],
  ['storetag-varnish', 'Vernis', 'vernis', 'storetagcat-finishing-paint-supplies'],
  ['storetag-hand-tools', 'Handgereedschap', 'handgereedschap', 'storetagcat-tools-equipment'],
  ['storetag-power-tools', 'Elektrisch gereedschap', 'elektrisch-gereedschap', 'storetagcat-tools-equipment'],
  ['storetag-cutting-tools', 'Snijgereedschap', 'snijgereedschap', 'storetagcat-tools-equipment'],
  ['storetag-lighting', 'Verlichting', 'verlichting', 'storetagcat-electronics-lighting'],
  ['storetag-microcontrollers', 'Microcontrollers', 'microcontrollers', 'storetagcat-electronics-lighting'],
  ['storetag-batteries', 'Batterijen', 'batterijen', 'storetagcat-electronics-lighting'],
  ['storetag-wigs', 'Pruiken', 'pruiken', 'storetagcat-wigs-styling'],
  ['storetag-lenses', 'Lenzen', 'lenzen', 'storetagcat-wigs-styling'],
  ['storetag-sfx-makeup', 'SFX-make-up', 'sfx-make-up', 'storetagcat-wigs-styling'],
] as const;

/** Broad materials that became several: whoever had one gets all of its replacements. */
const SPLIT: Record<string, string[]> = {
  'storetag-tools': ['storetag-hand-tools', 'storetag-power-tools', 'storetag-cutting-tools'],
  'storetag-electronics': ['storetag-lighting', 'storetag-microcontrollers', 'storetag-batteries'],
  'storetag-sewing-essentials': ['storetag-thread', 'storetag-zippers', 'storetag-buttons'],
  'storetag-paint': ['storetag-acrylic-paint', 'storetag-spray-paint', 'storetag-primer', 'storetag-varnish'],
  'storetag-vinyl-pleather': ['storetag-vinyl', 'storetag-pleather'],
};

/** Old material id -> the ids that take its place. */
type Replacements = Map<string, string[]>;

export async function up(ctx: MigrationContext): Promise<void> {
  const {materials, replacements} = planMaterials(await createDynamo(ctx.ddb).scan(ctx.tableName('StoreTag'), {consistent: true}));
  const categories = new Map<string, Item>(CATEGORIES.map(([id, name, slug, color], index) => [id, {name, slug, color, sortOrder: index + 1}]));

  await addMissing(ctx, 'StoreTagCategory', categories);
  await addMissing(ctx, 'StoreTag', materials);

  await updateRows(ctx, 'StoreTagCategory', row => categories.has(row.id) ? {set: categories.get(row.id), remove: ['deletedAt']} : undefined);
  await updateRows(ctx, 'StoreTag', row =>
    materials.has(row.id) ? {set: materials.get(row.id), remove: ['color', 'deletedAt']} : {remove: ['color']});

  await updateRows(ctx, 'Store', row => {
    const tagIds = replaceIds(row.tagIds, replacements);
    return tagIds && {set: {tagIds}};
  });
  await updateRows(ctx, 'Draft', row => {
    if (row.entityType !== 'Store') return undefined;
    const payload = parse(row.payload) as Item | null | undefined;
    const tagIds = replaceIds(payload?.tagIds, replacements);
    return tagIds && {set: {payload: JSON.stringify({...payload, tagIds})}};
  }, ['entityType', 'entityId']);
  await updateRows(ctx, 'Suggestion', row => {
    if (row.targetModule !== 'Store' || row.field !== 'tags' || row.status !== 'open') return undefined;
    const set: Item = {};
    for (const field of ['proposedValue', 'baseValue']) {
      const ids = replaceIds(parse(row[field]), replacements);
      if (ids) set[field] = JSON.stringify(ids);
    }
    return {set};
  });
  await replaceMappings(ctx, replacements);

  // Last: a run that fails before this point leaves every store with materials that still exist.
  await updateRows(ctx, 'StoreTag', row =>
    replacements.has(row.id) && !row.deletedAt ? {set: {deletedAt: new Date().toISOString()}} : undefined);
}

/**
 * The row each material ends up in. A material somebody already added under one of the new names is reused; when there is
 * more than one row with that name, the others are replaced by it, because a name is unique over all categories.
 */
function planMaterials(rows: Item[]): { materials: Map<string, Item>; replacements: Replacements } {
  const live = rows.filter(row => !row.deletedAt);
  const ownIds = new Set<string>([...MATERIALS.map(([id]) => id), ...Object.keys(SPLIT)]);
  const idOf = new Map<string, string>();
  const materials = new Map<string, Item>();
  const replacements: Replacements = new Map();

  for (const [id, name, slug, categoryId] of MATERIALS) {
    const added = live
      .filter(row => !ownIds.has(row.id) && String(row.name ?? '').trim().toLowerCase() === name.toLowerCase())
      .sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')) || a.id.localeCompare(b.id));
    const kept = live.some(row => row.id === id) ? id : added[0]?.id ?? id;
    idOf.set(id, kept);
    materials.set(kept, {name, slug, categoryId});
    for (const row of added) if (row.id !== kept) replacements.set(row.id, [kept]);
  }
  for (const [id, into] of Object.entries(SPLIT)) replacements.set(id, into.map(target => idOf.get(target)!));
  return {materials, replacements};
}

/** The list with every replaced id swapped for what takes its place, without duplicates; undefined when nothing changes. */
function replaceIds(ids: unknown, replacements: Replacements): string[] | undefined {
  if (!Array.isArray(ids) || !ids.some(id => replacements.has(id))) return undefined;
  return [...new Set(ids.flatMap(id => replacements.get(id) ?? [id]))];
}

function parse(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    // Not JSON: nobody can read it, so it holds no material.
    return undefined;
  }
}

/** One row per tip material and store material, so a split material needs extra rows. The old row changes last. */
async function replaceMappings(ctx: MigrationContext, replacements: Replacements) {
  const dynamo = createDynamo(ctx.ddb);
  const table = ctx.tableName('MaterialMapping');
  const nameOf = (row: Item) => String(row.materialName ?? '').trim().toLowerCase();
  const rows = await dynamo.scan(table, {consistent: true});
  const linked = new Set(rows.map(row => `${nameOf(row)}\n${row.tagId}`));
  const firstOf = new Map<string, string>();
  const extra = new Map<string, Item>();
  const redundant: Item[] = [];

  for (const row of rows) {
    const missing = replacements.get(row.tagId)?.filter(tagId => !linked.has(`${nameOf(row)}\n${tagId}`));
    if (!missing) continue;
    for (const tagId of missing) linked.add(`${nameOf(row)}\n${tagId}`);
    const [first, ...others] = missing;
    if (first) firstOf.set(row.id, first);
    else redundant.push(row);
    for (const tagId of others) extra.set(`${row.id}-${tagId}`, {materialName: row.materialName, tagId});
  }

  await addMissing(ctx, 'MaterialMapping', extra);
  await updateRows(ctx, 'MaterialMapping', row => replacements.has(row.tagId) && firstOf.has(row.id) ? {set: {tagId: firstOf.get(row.id)}} : undefined);
  for (const {id, tagId} of redundant) {
    ctx.throwIfStopped();
    if (ctx.dryRun) {
      ctx.logger.info(`would delete MaterialMapping ${id}: the material already has every replacement`);
      continue;
    }
    try {
      await dynamo.delete(table, {id}, {condition: {expression: '#was = :was', names: {'#was': 'tagId'}, values: {':was': tagId}}});
    } catch (error) {
      if (!isConditionFailed(error)) throw error;
    }
  }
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
