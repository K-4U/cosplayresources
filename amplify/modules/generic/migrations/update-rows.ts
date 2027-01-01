import type {MigrationContext} from 'ddb-migration-tools';
import {isDeepStrictEqual} from 'util';
import {createDynamo, isConditionFailed, type Item} from '../shared/dynamo';
import {migrationMark} from '../shared/migrated';

const MAX_ATTEMPTS = 5;

/**
 * Runs `change` over every row of a model and writes what it returns: fields to `set`, fields to `remove`, or undefined to
 * leave the row alone. Writes nothing in a dry run, nor for a row that is already right, so it can run twice. Safe while the
 * site is live: a row that somebody changed or deleted in between is read again, never overwritten or brought back.
 * Top-level fields only: to change something inside an object, set the whole object.
 * `key`: the key attributes of the table. Reads the whole table into memory.
 */
export async function updateRows(
    ctx: Pick<MigrationContext, 'ddb' | 'tableName' | 'dryRun' | 'logger' | 'throwIfStopped'>,
    model: string,
    change: (row: Item) => { set?: Item; remove?: string[] } | undefined,
    key = ['id'],
): Promise<void> {
    const dynamo = createDynamo(ctx.ddb);
    const table = ctx.tableName(model);
    const rows = await dynamo.scan(table, {consistent: true});
    let changed = 0;

    for (const scanned of rows) {
        ctx.throwIfStopped();
        const keyOfRow = Object.fromEntries(key.map(field => [field, scanned[field]]));
        let row: Item | undefined = scanned;
        for (let attempt = 1; row; attempt++) {
            const current: Item = row;
            const {set = {}, remove = []} = change(current) ?? {};
            const nested = [...Object.keys(set), ...remove].find(field => field.includes('.'));
            if (nested) throw new Error(`updateRows: ${nested} is a nested field, set the whole ${nested.split('.')[0]} instead`);
            const fields = [
                ...Object.keys(set).filter(field => set[field] !== undefined && !isDeepStrictEqual(set[field], current[field])),
                ...remove.filter(field => current[field] !== undefined),
            ];
            if (!fields.length) break;
            if (ctx.dryRun) {
                ctx.logger.info(`would update ${model} ${JSON.stringify(keyOfRow)}: ${fields.join(', ')}`);
                changed++;
                break;
            }
            // Nothing this change is based on may have moved: every attribute that was read (not every Lambda touches
            // `updatedAt`), the absent ones it writes, and the key, which is gone when the row was deleted.
            const guarded = [...new Set([...Object.keys(current), ...fields, 'updatedAt', ...key])];
            try {
                await dynamo.update(table, keyOfRow, {
                    set: {...set, ...migrationMark()},
                    remove,
                    condition: {
                        expression: guarded.map((field, i) => current[field] === undefined ? `attribute_not_exists(#was${i})` : `#was${i} = :was${i}`).join(' AND '),
                        names: Object.fromEntries(guarded.map((field, i) => [`#was${i}`, field])),
                        values: Object.fromEntries(guarded.flatMap((field, i) => current[field] === undefined ? [] : [[`:was${i}`, current[field]]])),
                    },
                });
                changed++;
                break;
            }
            catch (error) {
                if (!isConditionFailed(error) || attempt === MAX_ATTEMPTS) throw error;
                row = await dynamo.get(table, keyOfRow);
            }
        }
    }
    ctx.logger.info(`${model}: ${ctx.dryRun ? 'would update' : 'updated'} ${changed} of ${rows.length} rows`);
}
