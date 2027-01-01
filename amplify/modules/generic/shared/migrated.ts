import {randomUUID} from 'crypto';
import type {Item} from './dynamo';

/** Attribute a data migration sets on every row it writes. Not in the schema, so no client can read or write it. */
export const MIGRATION_MARK = '_migrationMark';

/**
 * Goes into every row a migration writes. New on every write: the attribute stays on the row, so only a mark that CHANGED
 * tells a migration's write from a later one by somebody else.
 */
export const migrationMark = () => ({[MIGRATION_MARK]: randomUUID()});

/** True when a data migration made this change (a stream record's images, unmarshalled). A delete leaves no mark. */
export const isMigrated = (oldRow: Item | undefined, newRow: Item | undefined): boolean =>
    Boolean(newRow?.[MIGRATION_MARK]) && newRow?.[MIGRATION_MARK] !== oldRow?.[MIGRATION_MARK];
