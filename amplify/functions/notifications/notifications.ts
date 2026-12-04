import {createHash} from 'crypto';
import {cleanParams, type ModuleNotifications} from '../../../src/modules/notifications/declarations';
import {findDeclaration} from '../../../src/modules/notifications/registry';
import {NOTIFICATION_DECLARATIONS} from '../../../src/modules/notifications/registry.generated';
import {isTypeEnabled} from '../../../src/modules/notifications/settings';

/**
 * Pure core of the notifications Lambda (spec: brainstorms/2026-12-04-notification-system.md). It owns every rule that
 * is not UI: validate a request against the modules' declarations, work out the recipients (one user, or every
 * Admin/Moderator), honour each recipient's switches, write one row each, and stamp staff rows as handled. AWS, the
 * clock and the declarations are injected so the tests run without AWS.
 */

export const EXPIRY_DAYS = 90;
const MAX_ID_LENGTH = 128;
export const MAX_DEDUPE_KEY_LENGTH = 200;
const KIND_PATTERN = /^[A-Za-z][A-Za-z0-9]{0,40}$/;

export interface NotificationRow {
    id: string;
    module: string;
    type: string;
    targetKind: string;
    targetId: string;
    targetKey: string;
    /** AWSJSON: a JSON string. */
    params: string;
    sentAt: string;
    /** Epoch seconds: DynamoDB TTL. */
    expiresAt: number;
    /** The recipient's Cognito `sub`. */
    owner: string;
}

export interface NotificationsDeps {
    declarations?: readonly ModuleNotifications[];
    /** Cognito `sub` of every Admin and Moderator. */
    listStaffIds(): Promise<string[]>;
    /** The `values` of the recipient's Notifications `ModuleSettings` row; undefined when they have none (all on). */
    readSettings(userId: string): Promise<Record<string, unknown> | undefined>;
    /** Writes the row through AppSync (so subscriptions fire). `exists` = the id was taken: a retried event. */
    createRow(row: NotificationRow): Promise<'created' | 'exists'>;
    rowsByTarget(targetKey: string): Promise<Array<{ id: string; handledAt?: string }>>;
    stampHandled(id: string, stamp: { handledAt: string; handledBy: string }): Promise<void>;
    now?: () => Date;
}

export interface DeliverResult {
    status: 'delivered' | 'invalid';
    reason?: string;
    created: number;
    skipped: number;
}

export function targetKeyOf(module: string, target: { kind: string; id: string }): string {
    return `${module}#${target.kind}#${target.id}`;
}

/** A hash of (identity, recipient): the same identity can never write a second row for the same person. */
export function rowIdOf(identity: string, recipient: string): string {
    return createHash('sha256').update(`${identity}\n${recipient}`).digest('hex').slice(0, 40);
}

function isId(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH;
}

function parseTarget(value: unknown): { kind: string; id: string } | undefined {
    const target = value as { kind?: unknown; id?: unknown } | null | undefined;
    if (typeof target?.kind !== 'string' || !KIND_PATTERN.test(target.kind) || !isId(target.id)) return undefined;
    return {kind: target.kind, id: target.id};
}

export function createNotifications(deps: NotificationsDeps) {
    const declarations = deps.declarations ?? NOTIFICATION_DECLARATIONS;
    const now = deps.now ?? (() => new Date());

    function invalid(reason: string): DeliverResult {
        return {status: 'invalid', reason, created: 0, skipped: 0};
    }

    /**
     * One `notify()` request. `eventId` is the id of the EventBridge event (stable across SQS redeliveries); a request
     * with a `dedupeKey` is identified by that key instead, so it also survives a producer that sends it twice.
     */
    async function deliver(eventId: string, raw: unknown): Promise<DeliverResult> {
        const request = (raw ?? {}) as Record<string, unknown>;
        const declaration = findDeclaration(request.module, request.type, declarations);
        if (!declaration) return invalid('unknown_type');
        const module = request.module as string;
        const type = request.type as string;

        const target = parseTarget(request.target);
        if (!target) return invalid('bad_target');
        const params = cleanParams(declaration, request.params);
        if (!params) return invalid('bad_params');
        const actor = typeof request.actor === 'string' ? request.actor : undefined;
        // A producer that must send something at most once (a milestone) names it; otherwise the event is the identity.
        if (request.dedupeKey !== undefined && !(typeof request.dedupeKey === 'string' && request.dedupeKey.length > 0 && request.dedupeKey.length <= MAX_DEDUPE_KEY_LENGTH)) {
            return invalid('bad_dedupe_key');
        }
        const identity = typeof request.dedupeKey === 'string' ? `key:${request.dedupeKey}` : `event:${eventId}`;

        let recipients: string[];
        if (declaration.audience === 'user') {
            if (!isId(request.to)) return invalid('missing_recipient');
            recipients = [request.to];
        }
        else {
            if (request.to !== undefined) return invalid('staff_type_with_recipient');
            recipients = [...new Set(await deps.listStaffIds())];
        }
        // Nobody is notified about their own action.
        recipients = recipients.filter(recipient => recipient !== actor);

        const sentAt = now();
        const expiresAt = Math.floor(sentAt.getTime() / 1000) + EXPIRY_DAYS * 24 * 3600;
        let created = 0;
        let skipped = 0;
        for (const recipient of recipients) {
            // A muted type never becomes a row, so it never rings or toasts either.
            const settings = declaration.mutable ? await deps.readSettings(recipient) : undefined;
            if (!isTypeEnabled(settings, module, type, declaration.mutable)) {
                skipped++;
                continue;
            }
            const outcome = await deps.createRow({
                id: rowIdOf(identity, recipient),
                module, type,
                targetKind: target.kind,
                targetId: target.id,
                targetKey: targetKeyOf(module, target),
                params: JSON.stringify(params),
                sentAt: sentAt.toISOString(),
                expiresAt,
                owner: recipient,
            });
            if (outcome === 'created') created++;
            else skipped++;
        }
        return {status: 'delivered', created, skipped};
    }

    /** A moderator resolved an item: every staff row of it shows "handled by <name>" and leaves the unread count. */
    async function markHandled(raw: unknown): Promise<number> {
        const request = (raw ?? {}) as { module?: unknown; target?: unknown; by?: { name?: unknown } };
        const target = parseTarget(request.target);
        const name = typeof request.by?.name === 'string' ? request.by.name.slice(0, 80) : '';
        if (typeof request.module !== 'string' || !target || !name) return 0;

        const handledAt = now().toISOString();
        const rows = (await deps.rowsByTarget(targetKeyOf(request.module, target))).filter(row => !row.handledAt);
        await Promise.all(rows.map(row => deps.stampHandled(row.id, {handledAt, handledBy: name})));
        return rows.length;
    }

    return {deliver, markHandled};
}
