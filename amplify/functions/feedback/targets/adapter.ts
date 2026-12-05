import type {DynamoDBClient, TransactWriteItem} from '@aws-sdk/client-dynamodb';
import type {Caller} from '../../../shared/caller';
import type {FieldSpec, SuggestionValue} from '../../../../src/modules/feedback/core';
import type {DynamoKit} from '../dynamo';

/**
 * What the module-agnostic feedback core needs to know about ONE module that takes reports and suggested edits
 * (design: brainstorms/2026-12-05-generic-feedback-design.md). The core owns the rows, the rate limits, the caps, the
 * decisions' bookkeeping and the notifications of the reporter; an adapter owns everything about the module's own
 * entity: how it is loaded and owned, what a confirmed report or an accepted suggestion does to it.
 * To take another module: write an adapter factory in this folder and add it to `adapters` in handler.ts.
 */

export type Item = Record<string, any>;

/** The `FeedbackResult` custom type. Expected refusals come back in `error`, never as an exception. */
export interface FeedbackResult {
    id?: string;
    error?: 'INVALID_INPUT' | 'TARGET_NOT_FOUND' | 'NOT_FOUND' | 'NO_CHANGE' | 'RATE_LIMITED' | 'TOO_MANY_OPEN' | 'ALREADY_DECIDED' | 'NOT_ALLOWED';
    retryAfter?: number;
}

/** A module-specific operation (Store: reopenStore, unpublishStore) the same Lambda answers. */
export type Operation = (identity: unknown, args: Item) => Promise<FeedbackResult>;

/** One target as the caller sees it. */
export interface TargetContext {
    /** The live row; undefined for an unknown or deleted target. */
    live: Item | undefined;
    /** The target exists in some form (a never-published store has only a draft). */
    known: boolean;
    /** The caller owns it. Decided from the stored rows and the caller's identity, never from arguments. */
    owned: boolean;
    /** Whatever else the adapter loaded and wants to see again in its hooks (the store: its draft). */
    data?: unknown;
}

/** What a confirmed report or an accepted suggestion writes to the module's own rows, and what follows the commit. */
export interface Effects {
    /** Added to the one transaction that also decides the report or suggestion. */
    steps: TransactWriteItem[];
    /** Runs after the transaction committed (notifications, pictures). Must not throw for expected failures. */
    afterCommit?: () => Promise<unknown>;
}

export interface ReportConfirmation {
    report: Item;
    caller: Caller & { sub: string };
    live: Item;
    context: TargetContext;
    note: string | undefined;
    /** The moderator's own pick of how to take the target offline (raw argument of `decideReport`). */
    unpublishReason: unknown;
    timestamp: string;
}

export interface SuggestionApplication {
    suggestion: Item;
    caller: Caller & { sub: string };
    live: Item;
    context: TargetContext;
    field: string;
    /** Already cleaned by `cleanValue`. */
    value: SuggestionValue;
    /** The live value of the field right now. */
    before: SuggestionValue;
    timestamp: string;
}

/** What the core hands an adapter factory: the shared helpers, bound to the adapter's module. */
export interface AdapterEnv {
    dynamo: Pick<DynamoDBClient, 'send'>;
    kit: DynamoKit;
    now: () => Date;
    newId: () => string;
    /** One AuditLog row (a transact step) about the target. */
    auditRow: (caller: Caller, targetId: string, entry: {
        field: string;
        action?: 'update' | 'delete';
        oldValue?: unknown;
        newValue?: unknown;
        targetUserId?: string;
        reason?: string;
    }) => TransactWriteItem;
    /** Tells the target's owner what somebody else did (never what they did themselves). */
    tellOwner: (live: Item, caller: Caller, request: { type: string; target: { kind: string; id: string }; params?: Record<string, unknown> }) => Promise<void>;
}

export interface FeedbackTargetAdapter {
    /** The AppModule key: what `targetModule` holds on a Report / Suggestion row and in the audit log. */
    readonly module: string;
    /** The kind of the target in a notification (`store`): what a click opens. */
    readonly targetKind: string;
    /** The reasons somebody can report the target for. */
    readonly reasons: readonly string[];
    /** The reasons that point at another target (`relatedTargetId`): a duplicate of ... */
    readonly relatedReasons: readonly string[];
    /** The fields a suggestion can change, keyed by the name a suggestion carries. Empty: the module takes none. */
    readonly suggestible: Readonly<Record<string, FieldSpec>>;

    /** The live row, undefined for an unknown or deleted target. */
    loadLive(targetId: string): Promise<Item | undefined>;
    /** The target as `sub` sees it (`sub` undefined: nobody owns it). */
    context(targetId: string, sub: string | undefined): Promise<TargetContext>;
    ownerOf(live: Item): string | undefined;
    /** Whether this caller may file something on the target (it is public, or they own it, or they are staff). */
    mayFile(live: Item, who: { staff: boolean; owned: boolean }): boolean;
    /** Another target of the module, for a related reason. */
    relatedExists(relatedTargetId: string): Promise<boolean>;
    /** A report that would change nothing (the store is already closed). */
    reportChangesNothing(reason: string, live: Item): boolean;
    /** A proposed value cleaned to its field (and normalised, like a website); `undefined` when it does not fit. */
    cleanValue(field: string, raw: unknown): SuggestionValue | undefined;
    /** The live value of a suggestible field. */
    readValue(field: string, live: Item): SuggestionValue;

    /** What confirming a report does to the target. */
    onReportConfirmed(confirmation: ReportConfirmation): Effects;
    /** How an accepted suggestion goes live (the value differs from the live one: the core checked). */
    applySuggestion(application: SuggestionApplication): Effects;

    /** Module-specific operations, dispatched by name next to the generic ones. */
    readonly operations?: Readonly<Record<string, Operation>>;
}

/** A module's adapter, built once the core has its shared helpers. */
export type AdapterFactory = (env: AdapterEnv) => FeedbackTargetAdapter;
