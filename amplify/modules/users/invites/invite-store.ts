import {createHash, randomInt} from 'crypto';
import {type Condition, type Dynamo, isConditionFailed, type Item} from '#shared/dynamo';
import {
    INVITE_ALPHABET,
    INVITE_CODE_LENGTH,
    INVITE_NOTE_MAX_LENGTH,
    type InviteCheck,
    type InviteStatus,
    normalizeInviteCode,
} from './invite-code';

/**
 * Everything that reads or writes the invite table. One code admits one account:
 *
 *   open -> reserved (sign-up sent) -> used (email verified, or the social account claimed)
 *
 * A reservation belongs to its username or email address, so the same person can retry. It lapses after a day, and then
 * another person can take the code. An open or reserved code can be revoked.
 */
export interface InviteRow {
    code: string;
    status: InviteStatus;
    note?: string;
    createdAt: string;
    createdBy: string;
    /** Who holds (reserved) or used the code. */
    username?: string;
    /** Only while reserved: sha256 of the email address, to recognise a retry without storing the address. */
    emailHash?: string;
    reservedUntil?: string;
    usedBy?: string;
    usedAt?: string;
}

const RESERVATION_MS = 24 * 60 * 60 * 1000;
const STATUS = {'#status': 'status'};

const hashEmail = (email: string) => createHash('sha256').update(email.trim().toLowerCase()).digest('hex');

function randomCode(): string {
    return Array.from({length: INVITE_CODE_LENGTH}, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]).join('');
}

/** Runs a conditional write: false when its condition did not hold, any other failure is thrown. */
async function wrote(write: Promise<unknown>): Promise<boolean> {
    try {
        await write;
        return true;
    } catch (error) {
        if (isConditionFailed(error)) return false;
        throw error;
    }
}

export function createInviteStore(dynamo: Dynamo, table: string, now: () => Date = () => new Date()) {
    return {
        async create(createdBy: string, note?: string | null): Promise<InviteRow> {
            for (let attempt = 0; attempt < 3; attempt++) {
                const row: InviteRow = {
                    code: randomCode(),
                    status: 'open',
                    note: note?.trim().slice(0, INVITE_NOTE_MAX_LENGTH) || undefined,
                    createdAt: now().toISOString(),
                    createdBy,
                };
                const condition: Condition = {expression: 'attribute_not_exists(code)'};
                if (await wrote(dynamo.put(table, row as Item, {condition}))) return row;
            }
            throw new Error('No free invite code found');
        },

        /** Every invite, newest first. */
        async list(): Promise<InviteRow[]> {
            const rows = await dynamo.scan(table, {consistent: true}) as InviteRow[];
            return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        },

        /**
         * A reserved code is `valid` here: the person who reserved it may have reloaded the page. `reserve` decides whether
         * it is really theirs.
         */
        async check(input: string | null | undefined): Promise<InviteCheck> {
            const code = normalizeInviteCode(input);
            const row = code ? await dynamo.get(table, {code}) as InviteRow | undefined : undefined;
            if (!row) return 'unknown';
            return row.status === 'used' || row.status === 'revoked' ? row.status : 'valid';
        },

        /** Holds a code for one sign-up. False when it is unknown, used, revoked or held by somebody else. */
        async reserve(input: string | null | undefined, holder: {username: string; email: string}): Promise<boolean> {
            const code = normalizeInviteCode(input);
            if (!code) return false;
            const emailHash = hashEmail(holder.email);
            return wrote(dynamo.update(table, {code}, {
                set: {
                    status: 'reserved',
                    username: holder.username,
                    emailHash,
                    reservedUntil: new Date(now().getTime() + RESERVATION_MS).toISOString(),
                },
                condition: {
                    expression: '#status = :open OR (#status = :held AND (username = :holder OR emailHash = :holderEmail OR reservedUntil < :now))',
                    names: STATUS,
                    values: {':open': 'open', ':held': 'reserved', ':holder': holder.username, ':holderEmail': emailHash, ':now': now().toISOString()},
                },
            }));
        },

        /**
         * Turns the reservation of this username into a used code. Also true when this account already used one (Cognito
         * retries its triggers). False: there is no reservation (any more), so this account has no invite.
         */
        async redeem(username: string, sub: string): Promise<boolean> {
            const rows = await dynamo.scan(table, {consistent: true, where: {username}}) as InviteRow[];
            if (rows.some(row => row.status === 'used' && row.usedBy === sub)) return true;
            const held = rows.find(row => row.status === 'reserved');
            if (!held) return false;
            return wrote(dynamo.update(table, {code: held.code}, {
                set: {status: 'used', usedBy: sub, usedAt: now().toISOString()},
                remove: ['emailHash', 'reservedUntil'],
                condition: {
                    expression: '#status = :held AND username = :holder',
                    names: STATUS,
                    values: {':held': 'reserved', ':holder': username},
                },
            }));
        },

        /** False when the code does not exist or was already used. */
        async revoke(input: string): Promise<boolean> {
            const code = normalizeInviteCode(input);
            if (!code) return false;
            return wrote(dynamo.update(table, {code}, {
                set: {status: 'revoked'},
                remove: ['username', 'emailHash', 'reservedUntil'],
                condition: {
                    expression: '#status IN (:open, :held)',
                    names: STATUS,
                    values: {':open': 'open', ':held': 'reserved'},
                },
            }));
        },

        /** After the beta: removes every row (who invited whom is personal data). Never the table. */
        async deleteAll(): Promise<number> {
            const rows = await dynamo.scan(table, {projection: ['code']});
            for (const {code} of rows) await dynamo.delete(table, {code});
            return rows.length;
        },
    };
}

export type InviteStore = ReturnType<typeof createInviteStore>;

/** The table name every Lambda gets from `allowInvites` (invites-table.ts). */
export function invitesTableName(): string {
    const name = process.env.INVITES_TABLE;
    if (!name) throw new Error('INVITES_TABLE env var not set');
    return name;
}
