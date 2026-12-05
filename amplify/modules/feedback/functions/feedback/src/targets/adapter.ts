import type {Caller} from '../../../../../generic/shared/caller';
import type {FieldSpec, SuggestionValue} from '../../../../../../../src/modules/feedback/core';
import type {Dynamo, TransactStep} from '../../../../../generic/shared/dynamo';

/**
 * What the module-agnostic feedback core needs to know about ONE module that takes reports and suggested edits
 * (design: brainstorms/2026-12-05-generic-feedback-design.md). The core owns the rows, the rate limits, the caps, the
 * decisions' bookkeeping and the notifications of the reporter; an adapter owns everything about the module's own
 * entity: how it is loaded and owned, what a confirmed report or an accepted suggestion does to it.
 * To take another module: write an adapter factory in this folder and add it to `adapters` in handler.ts.
 */

export type Item = Record<string, any>;

/**
 * Why a call was refused, as data. `ALREADY_EXISTS`, `UNVERIFIABLE` and `UNAVAILABLE` only come from an adapter's
 * `prepareSuggestion`: the proposed value is already there, cannot be verified, or the service that verifies it is down.
 */
export type FeedbackError = 'INVALID_INPUT' | 'TARGET_NOT_FOUND' | 'NOT_FOUND' | 'NO_CHANGE' | 'RATE_LIMITED' | 'TOO_MANY_OPEN' | 'ALREADY_DECIDED'
    | 'ALREADY_REPORTED' | 'NOT_ALLOWED' | 'ALREADY_EXISTS' | 'UNVERIFIABLE' | 'UNAVAILABLE';

/** The `FeedbackResult` custom type. Expected refusals come back in `error`, never as an exception. */
export interface FeedbackResult {
    id?: string;
    error?: FeedbackError;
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
    steps: TransactStep[];
    /** Runs after the transaction committed (notifications, pictures). Must not throw for expected failures. */
    afterCommit?: () => Promise<unknown>;
}

export interface ReportConfirmation {
    report: Item;
    caller: Caller & { sub: string };
    live: Item;
    context: TargetContext;
    /** The part of the target the report is about (`loadSubTarget`), when it has one and it still exists. */
    subTarget: Item | undefined;
    note: string | undefined;
    /**
     * What the decider chose to do to the target besides recording the decision (`decideReport`'s `action`, one of the
     * adapter's `confirmActions`, checked by the core); undefined: confirmed, nothing to do in the system.
     */
    action: string | undefined;
    /** The text that goes with the action (a comment's replacement): cleaned, at most `MAX_ACTION_TEXT_LENGTH`. */
    text: string | undefined;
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
    /** What `prepareSuggestion` kept next to the value when the suggestion was made (the verified address); undefined: nothing. */
    prepared: unknown;
    timestamp: string;
}

/** What `prepareSuggestion` makes of a proposed value: the value to keep, and what the apply step will need again. */
export interface PreparedSuggestion {
    value: SuggestionValue;
    prepared?: unknown;
}

/** What the core hands an adapter factory: the shared helpers, bound to the adapter's module. */
export interface AdapterEnv {
    dynamo: Dynamo;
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
    }) => TransactStep;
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
    /**
     * The reasons that point at a PART of the target (`subTargetId`: the store's branch): refused as INVALID_INPUT without one
     * that `loadSubTarget` finds. A person has at most one open report per part (`ALREADY_REPORTED`), whatever `onePerPerson` says.
     * Default: none.
     */
    readonly subTargetReasons?: readonly string[];
    /** The fields a suggestion can change, keyed by the name a suggestion carries. Empty: the module takes none. */
    readonly suggestible: Readonly<Record<string, FieldSpec>>;
    /**
     * Only Moderators and Admins decide reports on this module and read `targetFeedback`; the owner is not even told that a
     * report was filed (the staff alert `reportFiled` goes out for every report). False: the owner decides too (stores).
     */
    readonly staffOnly: boolean;
    /** One OPEN report per person per target: a second one is refused (`ALREADY_REPORTED`) until the first is decided. */
    readonly onePerPerson: boolean;
    /**
     * What `decideReport` accepts as `action` besides "none" (the store: its unpublish reasons; comments: delete, edit).
     * Anything else is refused as INVALID_INPUT. Empty: the module takes no action, confirming only records the decision.
     */
    readonly confirmActions: readonly string[];
    /** The `confirmActions` a report with THIS reason accepts (a subset of `confirmActions`). Default: all of them. */
    confirmActionsFor?(reason: string): readonly string[];
    /**
     * The `confirmActions` that cannot be taken without a text (a comment's replacement): confirming with one of them and no
     * text is refused as INVALID_INPUT. Other actions ignore a text. Default: none.
     */
    readonly textActions?: readonly string[];
    /**
     * Whether a report on a removed target (see `removed`) can still be confirmed without an action: the decision is
     * recorded and the reporter is told. False (the store: it needs its row): confirming is refused as TARGET_NOT_FOUND.
     * Dismissing always works.
     */
    readonly confirmsWithoutTarget: boolean;

    /** The live row, undefined for an unknown or deleted target. A module that keeps removed rows (a soft-deleted comment) returns them. */
    loadLive(targetId: string): Promise<Item | undefined>;
    /** Whether the target is gone for readers (no row, or a row that says so): reports on it stay in the queue, marked removed. */
    removed(live: Item | undefined): boolean;
    /**
     * What staff should read about the target when they decide (a comment's text, from the audit log once it was deleted).
     * Staff-only, never goes into a notification. Defining it also makes the queue and `targetFeedback` load the live row of
     * every reported target and mark `removed` (the store defines nothing: that stays free).
     */
    inspectTarget?(targetId: string, live: Item | undefined): Promise<{ text?: string } | undefined>;
    /** The target as `sub` sees it (`sub` undefined: nobody owns it). */
    context(targetId: string, sub: string | undefined): Promise<TargetContext>;
    ownerOf(live: Item): string | undefined;
    /** Whether this caller may file something on the target (it is public, or they own it, or they are staff). */
    mayFile(live: Item, who: { staff: boolean; owned: boolean }): boolean;
    /** Another target of the module, for a related reason. */
    relatedExists(relatedTargetId: string): Promise<boolean>;
    /** The part of a target a report is about, undefined when it is gone (deleted, or not a part of this target). */
    loadSubTarget?(targetId: string, subTargetId: string): Promise<Item | undefined>;
    /** A report that would change nothing (the store is already closed). `subTarget`: the part it is about, if any. */
    reportChangesNothing(reason: string, live: Item, subTarget?: Item): boolean;
    /** A proposed value cleaned to its field (and normalised, like a website); `undefined` when it does not fit. */
    cleanValue(field: string, raw: unknown): SuggestionValue | undefined;
    /** The live value of a suggestible field. */
    readValue(field: string, live: Item): SuggestionValue;
    /**
     * The one async step between a cleaned value and the row: verifies the value against the outside world (the store's
     * branch address against PDOK) and returns the value to KEEP plus what the apply step needs again (`prepared`). Runs
     * after the caller's checks and budget, before anything is written. `undefined`: this field needs no preparing. A
     * prepared suggestion is applied from the stored value as it is (never cleaned again, it was made here, not by the client).
     */
    prepareSuggestion?(request: { field: string; value: SuggestionValue; targetId: string; live: Item; caller: Caller & { sub: string } }): Promise<PreparedSuggestion | { error: FeedbackError } | undefined>;

    /** What confirming a report does to the target. */
    onReportConfirmed(confirmation: ReportConfirmation): Effects | Promise<Effects>;
    /** How an accepted suggestion goes live (the value differs from the live one: the core checked). */
    applySuggestion(application: SuggestionApplication): Effects | Promise<Effects>;

    /** Module-specific operations, dispatched by name next to the generic ones. */
    readonly operations?: Readonly<Record<string, Operation>>;
}

/** A module's adapter, built once the core has its shared helpers. */
export type AdapterFactory = (env: AdapterEnv) => FeedbackTargetAdapter;
