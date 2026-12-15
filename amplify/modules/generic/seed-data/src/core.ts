import type {Item} from '#shared/dynamo';

/**
 * Seed upsert: every row of the seed files is created when its id is missing, and brought back to the seed values when
 * it exists and differs. Rows that are not in the seed files are never touched (user-made tags stay), and nothing is
 * ever deleted. Rows are matched on `id` (the seed ids are fixed, e.g. `storetag-filament`), never on the name.
 */

/** What the seed owns on a row. `createdAt` is kept on an existing row; `updatedAt` moves only when something changed. */
export const SEEDED_FIELDS = ['name', 'slug', 'color', 'categoryId', 'sortOrder'] as const;

export interface SeedSender {
    get(table: string, key: Item, options?: {consistent?: boolean}): Promise<Item | undefined>;
    put(table: string, item: Item): Promise<void>;
    update(table: string, key: Item, options: {set?: Item}): Promise<Item | undefined>;
}

export interface SeedSet {
    /** The Amplify model name (for the report). */
    model: string;
    table: string;
    rows: Item[];
}

export interface SeedReport {
    model: string;
    created: number;
    updated: number;
    unchanged: number;
}

/** True when the row in the table already holds the seed values (an absent field and `null` count as equal). */
export function differs(existing: Item, seed: Item): boolean {
    return SEEDED_FIELDS.some(field => (existing[field] ?? null) !== (seed[field] ?? null));
}

export async function seedReferenceData(dynamo: SeedSender, sets: SeedSet[], now: () => string = () => new Date().toISOString()): Promise<SeedReport[]> {
    const reports: SeedReport[] = [];
    for (const {model, table, rows} of sets) {
        const report: SeedReport = {model, created: 0, updated: 0, unchanged: 0};
        for (const seed of rows) {
            const existing = await dynamo.get(table, {id: seed.id});
            if (!existing) {
                await dynamo.put(table, seed);
                report.created++;
            } else if (differs(existing, seed)) {
                const set: Item = {updatedAt: now()};
                for (const field of SEEDED_FIELDS) if (seed[field] !== undefined) set[field] = seed[field];
                await dynamo.update(table, {id: seed.id}, {set});
                report.updated++;
            } else {
                report.unchanged++;
            }
        }
        reports.push(report);
    }
    return reports;
}
