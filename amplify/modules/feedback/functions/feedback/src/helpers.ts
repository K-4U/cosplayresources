import {callerOf} from '../../../../generic/shared/caller';
import type {Caller} from '../../../../generic/shared/caller';
import {updateStep} from '../../../../generic/shared/dynamo';
import type {Item, TransactStep} from '../../../../generic/shared/dynamo';
import {ForbiddenError} from '../../../../generic/shared/forbidden';

/** Pure helpers shared by the core and the module adapters: input checks and who is calling. */

export const MODERATOR_GROUPS = ['Admin', 'Moderator'];

const MAX_AUDIT_VALUE = 1000;

/** Trimmed text; `undefined` when empty or absent; `null` when it is not text or longer than `max`. */
export function cleanText(value: unknown, max: number): string | undefined | null {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (text.length > max) return null;
    return text || undefined;
}

export function isId(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= 128;
}

export function isStaff(caller: Caller): boolean {
    return caller.groups.some(group => MODERATOR_GROUPS.includes(group));
}

export function requireUser(identity: unknown): Caller & { sub: string } {
    const caller = callerOf(identity);
    if (!caller.sub) throw new ForbiddenError('Unauthorized', {reason: 'not_signed_in'});
    return caller as Caller & { sub: string };
}

export function requireStaff(identity: unknown): Caller & { sub: string } {
    const caller = requireUser(identity);
    if (!isStaff(caller)) throw new ForbiddenError('Unauthorized', {reason: 'not_moderator'});
    return caller;
}

/** AWSJSON arrives as a JSON string; a value that is not valid JSON is taken as it is. */
export function parseJson(value: unknown): unknown {
    if (typeof value !== 'string') return value;
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

/** A value as it is kept in an audit row: text, cut to a sane length. */
export const shorten = (value: unknown): string => {
    const text = typeof value === 'string' ? value : JSON.stringify(value ?? null);
    return text.length > MAX_AUDIT_VALUE ? `${text.slice(0, MAX_AUDIT_VALUE - 1)}…` : text;
};

// -- the one step only feedback has -----------------------------------------------------------------------------------

/** Decides a row only while it is still open: the first decision wins. */
export const decideStep = (table: string, id: string, set: Item, remove: string[] = []): TransactStep =>
    updateStep(table, {id}, {
        set,
        remove,
        condition: {expression: 'attribute_exists(id) AND #open = :open', names: {'#open': 'status'}, values: {':open': 'open'}},
    });
