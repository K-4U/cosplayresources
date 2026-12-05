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

/** What a module loads once for its rows in the moderators' queue: its entities by id (names, live values) and its own extras. */
export interface FeedbackQueueData {
    /** The module's raw entities by id: a row names its entity with `labelOf` and compares a suggestion with the live value. */
    entities: Map<string, any>
    /** Whatever the module's own components need next to the entities (the stores: their tags). Opaque to the engine. */
    context?: Record<string, unknown>
}

/** One thing waiting in a module's own source. */
export interface FeedbackQueueEntry<TItem = any> {
    id: string
    /** When it was filed: the queue lists the oldest first. */
    createdAt: string
    item: TItem
}

/** What carrying out a decision from a source row came to: the words to show are i18n keys. */
export type FeedbackQueueResult = {ok: true; successKey: string} | {ok: false; errorKey: string}

/**
 * Something else a module's moderators review in the shared queue, next to its reports and suggested edits (the stores:
 * suggested shops and reports on shop addresses, which have their own backend). The page renders it without knowing it:
 * a filter chip, the rows, the busy and toast handling. The row component gets `item`, `entities`, `context` and `busy`
 * as props and emits `decide(action, ...args)`; `decide` here carries that out.
 */
export interface FeedbackQueueSource<TItem = any> {
    /** Unique within the module; the filter chip and the row key. */
    kind: string
    /** i18n keys of the row label ("Suggested shop") and the filter chip ("Suggested shops"). */
    labelKey: string
    pluralKey: string
    /** A full literal, so the icon generator finds it. */
    icon: string
    /** Reads everything of this kind that waits; `context` is merged over the module's own for these rows. */
    load(shared: FeedbackQueueData): Promise<{entries: FeedbackQueueEntry<TItem>[]; context?: Record<string, unknown>}>
    Row: Component
    decide(id: string, action: string, args: unknown[]): Promise<FeedbackQueueResult>
}

/** How a module takes part in the moderators' queue (`/admin/feedback`), beyond the reports and suggestions every target has. */
export interface FeedbackQueue {
    load(): Promise<FeedbackQueueData>
    sources?: readonly FeedbackQueueSource[]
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
    /** Reasons whose confirmation takes the target offline: staff then pick why (`unpublishReasons`). */
    readonly takesOfflineReasons: readonly string[]
    /** Why a moderator takes a target offline. */
    readonly unpublishReasons: readonly string[]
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
    /** What its rows in the moderators' queue need, and what else its moderators review there. */
    readonly queue: FeedbackQueue
    readonly components: {
        /** The input for the new value of ONE field. */
        readonly FieldInput: Component
        /** Today's value next to the suggested one. */
        readonly Diff: Component
        /** Picks the other target of `relatedReason`. */
        readonly RelatedPicker?: Component
    }
}

/**
 * A target as the engine hands it out: the module's declaration plus the key of the `AppModule` that registered it, which is
 * also the `targetModule` the backend stores (`Store`). A module never writes its own key here: the registry adds it.
 */
export type RegisteredFeedbackTarget<TEntity = any> = FeedbackTarget<TEntity> & {readonly module: string}
