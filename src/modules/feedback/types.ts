import type {Component} from 'vue'
import type {Schema} from '@amplify/data/resource'
import type {FieldSpec, SuggestionValue} from './core'

/** One report (the person's own, or any for staff) as the data client reads it. */
export type ReportRecord = Schema['Report']['type']
/** One suggested edit. `proposedValue` / `baseValue` travel as JSON strings. */
export type SuggestionRecord = Schema['Suggestion']['type']
/** One open report or suggestion as the target's owner and the moderators see it (`outdated`: the live value moved on). */
export type FeedbackItem = Schema['FeedbackItem']['type']

/** What the generic suggest dialog hands to a module's field input. */
export interface FeedbackFieldInputProps {
    field: string
    /** The raw entity the suggestion is about. */
    entity: any
    /** Whatever the page loaded for the module's own widgets (the stores: their tags). Opaque to the engine. */
    context?: Record<string, unknown>
}

/** What the engine hands to a module's diff component: a suggestion next to what the entity says now. */
export interface FeedbackDiffProps {
    /** A suggestion: an open `FeedbackItem` or the person's own `SuggestionRecord`. */
    item: {field?: string | null; proposedValue?: unknown; baseValue?: unknown}
    /** The live entity, to show what it says now; none: show the value the suggestion was made against. */
    entity?: any | null
    context?: Record<string, unknown>
}

/** What the engine hands to a module's picker for the other target a reason points at (a duplicate of ...). */
export interface FeedbackRelatedPickerProps {
    /** The target being reported: it cannot point at itself. */
    targetId: string
}

/** What the engine hands to a module's picker for the PART of the target a reason is about (the store's branch). */
export interface FeedbackSubTargetPickerProps {
    /** The target being reported. */
    targetId: string
}

/** What the engine hands to a module's label of the part a report is about, next to the report. */
export interface FeedbackSubTargetProps {
    subTargetId: string
    /** Whatever the page or the queue loaded for the module's own widgets. Opaque to the engine. */
    context?: Record<string, unknown>
}

/** What a module loads once for its rows in the moderators' queue: its entities by id (names, live values) and its own extras. */
export interface FeedbackQueueData {
    /** The module's raw entities by id: a row names its entity with `labelOf` and compares a suggestion with the live value. */
    entities: Map<string, any>
    /** Whatever the module's own components need next to the entities (the stores: their tags). Opaque to the engine. */
    context?: Record<string, unknown>
}

/** How a module takes part in the moderators' queue (`/admin/feedback`): every report and suggestion of a module is a row, whatever it is about. */
export interface FeedbackQueue {
    load(): Promise<FeedbackQueueData>
}

/** What a decider sends with a report: the decision, the optional note, and (confirm only) the action and its text. */
export interface ReportDecision {
    decision: 'confirm' | 'dismiss'
    note?: string
    /** One of `FeedbackTarget.confirm.options`; none: confirmed, nothing to do in the system. */
    action?: string
    /** The text that goes with an option that asks for one (a comment's replacement). */
    text?: string
}

/** One thing a decider can do to the target when confirming a report (the store: take it offline for a reason). */
export interface FeedbackConfirmOption {
    /** Sent as `action`; also the key of its label (`<labelGroup>.<value>`). */
    readonly value: string
    /** The option asks for a text first (sent as `text`, required), prefilled from `prefillOf` or the staff text. */
    readonly input?: 'text'
    /** The target's owner picks it too when deciding a report on their own target (a store's owner closing their own branch). Default: staff only. */
    readonly forOwner?: boolean
}

/**
 * What confirming a report can do besides recording the decision. The Lambda adapter lists the same values as its
 * `confirmActions` (and `confirmActionsFor`). EVERY confirmation, with or without options, asks for the optional note first.
 */
export interface FeedbackConfirm<TEntity = any> {
    /** The actions staff can pick, in the order they are offered. */
    readonly options: readonly FeedbackConfirmOption[]
    /** The values of `options` a report with this reason offers (the Lambda's `confirmActionsFor`). Default: every option; none: the reason has no action. */
    readonly optionsFor?: (reason: string) => readonly string[]
    /**
     * "No action in the system" is a choice (tips, comments, a store's branch reports): confirming may just record the
     * decision. Otherwise one option is picked. A function decides per reason.
     */
    readonly allowNone?: boolean | ((reason: string) => boolean)
    /** The option that is picked first for a report's reason. Default: none when `allowNone`, else the first option. */
    readonly defaultFor?: (reason: string) => string | undefined
    /** The i18n group under `<textKey>.feedback.` that holds the option labels. Default `confirmActions`. */
    readonly labelGroup?: string
    /** The text an option with an `input` starts with (a comment's current text). */
    readonly prefillOf?: (entity: TEntity) => string
}

/**
 * What one module declares to take reports and suggested edits on its items: registered through
 * `AppModule.feedbackTarget`, read by every component and composable of `src/modules/feedback/`. The Lambda has the matching
 * adapter (`amplify/modules/stores/feedback-target.ts`); the lists of reasons and fields come from one pure file the two share.
 * Words: the engine looks a text up at `<textKey>.feedback.<key>` first and at `feedback.<key>` second, so a module only
 * writes the words that name its own thing (reasons, fields, "this store is no longer available").
 */
export interface FeedbackTarget<TEntity = any> {
    /** The i18n namespace holding the module's own words, e.g. `stores` (`stores.feedback.reasons.scam`). */
    readonly textKey: string
    /** The analytics event prefix (`store`: `store_reported`, `store_edit_suggested`, ...). */
    readonly eventPrefix: string
    /** Report reasons, in the order they are offered. */
    readonly reasons: readonly string[]
    /** The reason that points at another target and asks for it (stores: `duplicate`). Needs `components.RelatedPicker`. */
    readonly relatedReason?: string
    /** The reasons that point at a PART of the target (stores: the branch reasons) and ask for it. Needs `components.SubTargetPicker`. */
    readonly subTargetReasons?: readonly string[]
    /** What confirming a report can do to the target (the store: take it offline for a reason). */
    readonly confirm: FeedbackConfirm<TEntity>
    /** Mirror of the adapter's `staffOnly`: only Moderator and Admin decide, so the owner never loads or sees the open items. */
    readonly staffOnly?: boolean
    /** The entity's owner; default `entity.owner`. */
    readonly ownerOf?: (entity: TEntity) => string | undefined
    /**
     * Whether reporting is offered for THIS entity to this person, besides having the `report` right on the module (tips and
     * comments: not for their author). The Lambda's `mayFile` stays the authority. Default: always.
     */
    readonly canReport?: (entity: TEntity, who: {isOwner: boolean; isStaff: boolean}) => boolean
    /** Why a suggestion is declined. */
    readonly declineReasons: readonly string[]
    /** The fields a suggestion can change, in the order they are offered. Empty: the module takes no suggestions. */
    readonly fields: Readonly<Record<string, FieldSpec>>
    /** One icon per field (a table of full literals: the icon scan reads whole string literals). */
    readonly fieldIcons: Readonly<Record<string, string>>
    /** The live value of a field, as a suggestion value. */
    readonly valueOf: (field: string, entity: TEntity) => SuggestionValue
    /** Cleans a proposed value to the shape of its field; `undefined`: it does not fit. */
    readonly cleanValue: (field: string, value: unknown) => SuggestionValue | undefined
    /** The words that name an entity (the store's name). */
    readonly labelOf: (entity: TEntity) => string
    /** Where an entity lives. */
    readonly routeOf: (id: string) => string
    /** The reasons that make sense for THIS entity (nothing to report about what is already known). Default: all. */
    readonly availableReasons?: (entity: TEntity) => readonly string[]
    /** The fields worth suggesting for THIS entity. Default: all. */
    readonly availableFields?: (entity: TEntity) => readonly string[]
    /** Fixes what the person typed before it is checked and sent (the stores give an address its `https://`). */
    readonly prepareValue?: (field: string, value: SuggestionValue) => SuggestionValue
    /** A reason the typed value cannot be sent (an address that cannot be used); `null` when it is fine. */
    readonly valueProblem?: (field: string, value: SuggestionValue) => string | null
    /** What its rows in the moderators' queue need. */
    readonly queue: FeedbackQueue
    readonly components: {
        /** The input for the new value of ONE field. */
        readonly FieldInput: Component
        /** Today's value next to the suggested one. */
        readonly Diff: Component
        /** Picks the other target of `relatedReason`. */
        readonly RelatedPicker?: Component
        /** Picks the part of the target a `subTargetReasons` reason is about (v-model: its id). */
        readonly SubTargetPicker?: Component
        /** Names the part a report is about (a branch's address), next to the report in a list. */
        readonly SubTarget?: Component
    }
}

/**
 * A target as the engine hands it out: the module's declaration plus the key of the `AppModule` that registered it, which is
 * also the `targetModule` the backend stores (`Store`). A module never writes its own key here: the registry adds it.
 */
export type RegisteredFeedbackTarget<TEntity = any> = FeedbackTarget<TEntity> & {readonly module: string}
