import type {FeedbackTarget} from '@/modules/feedback/types'
import StoreBranchLabel from './components/StoreBranchLabel.vue'
import StoreBranchPicker from './components/StoreBranchPicker.vue'
import StoreDuplicatePicker from './components/StoreDuplicatePicker.vue'
import StoreSuggestFieldInput from './components/StoreSuggestFieldInput.vue'
import StoreSuggestionDiff from './components/StoreSuggestionDiff.vue'
import {cleanSuggestionValue, DECLINE_REASONS, isOneOf, readSuggestionValue} from '../feedback/core'
import {BRANCH_ACTIONS, BRANCH_ACTIONS_FOR, BRANCH_REPORT_REASONS, FIELD_SPECS, isBranchReason, REPORT_REASONS, STORE_UNPUBLISH_REASONS, SUGGESTIBLE_FIELDS} from './storeOptions'
import {STORE_QUEUE} from './composables/storeQueue'
import {parseBranchAddress} from './utils/branchAddress'
import {isClosedStore} from './utils/storeClosed'
import {normalizeStoreUrl, storeUrlProblem} from './utils/storeUrl'

type StoreEntity = Record<string, any>

/** One icon per field (a table, never built from the name: the icon scan reads whole string literals). */
const FIELD_ICONS = {
    name: 'mdi:format-title',
    description: 'mdi:text-box-outline',
    url: 'mdi:web',
    priceRange: 'mdi:cash-multiple',
    shippingTime: 'mdi:truck-delivery-outline',
    shipFrom: 'mdi:warehouse',
    paymentMethods: 'mdi:credit-card-outline',
    languages: 'mdi:translate',
    tags: 'mdi:tag-multiple-outline',
    locations: 'mdi:map-marker-plus-outline',
} as const

/**
 * What a store is reported and edited for (`AppModule.feedbackTarget`): the reasons and fields come from `storeOptions.ts`,
 * the same file the `feedback` Lambda's store adapter reads. Its words live under `stores.feedback.*`.
 */
export const STORE_FEEDBACK_TARGET = {
    textKey: 'stores',
    eventPrefix: 'store',
    reasons: REPORT_REASONS,
    relatedReason: 'duplicate',
    subTargetReasons: BRANCH_REPORT_REASONS,
    // Confirming a duplicate or a scam takes the store offline (the moderator says why; the owner confirming their own gives none).
    // Confirming a branch report closes the branch (it stays, shown as closed) or deletes it, or does nothing; the owner picks too.
    // Every confirmation takes the optional note.
    confirm: {
        options: [...STORE_UNPUBLISH_REASONS.map(value => ({value})), ...BRANCH_ACTIONS.map(value => ({value, forOwner: true}))],
        optionsFor: reason => isBranchReason(reason) ? BRANCH_ACTIONS_FOR[reason] : reason === 'duplicate' || reason === 'scam' ? STORE_UNPUBLISH_REASONS : [],
        allowNone: reason => isBranchReason(reason),
        defaultFor: reason => isBranchReason(reason) ? BRANCH_ACTIONS_FOR[reason][0] : isOneOf(STORE_UNPUBLISH_REASONS, reason) ? reason : 'other',
    },
    declineReasons: DECLINE_REASONS,
    fields: FIELD_SPECS,
    fieldIcons: FIELD_ICONS,
    valueOf: (field, store) => readSuggestionValue(FIELD_SPECS[field as (typeof SUGGESTIBLE_FIELDS)[number]], store),
    cleanValue: (field, value) => isOneOf(SUGGESTIBLE_FIELDS, field) ? cleanSuggestionValue(FIELD_SPECS[field], value) : undefined,
    labelOf: store => store.name ?? '',
    routeOf: id => `/stores/${id}`,
    // Nothing to report about what is already known: a store that is marked closed, a website that is marked down.
    availableReasons: store => REPORT_REASONS.filter(reason =>
        !(reason === 'closed' && isClosedStore(store as never))
        && !(reason === 'website_dead' && (!store.url || store.websiteDownAt))),
    // A store without a website has no shipping to describe (the editor hides them too). A missing shop is suggested from the
    // store's shops card (it opens straight on that field), so it is not one of the fields to pick from.
    availableFields: store => SUGGESTIBLE_FIELDS.filter(field => field !== 'locations' && (store.url || (field !== 'shippingTime' && field !== 'shipFrom'))),
    // An address gets its `https://` like in the editor.
    prepareValue: (field, value) => field === 'url' && typeof value === 'string' && value.trim() ? normalizeStoreUrl(value) : value,
    valueProblem: (field, value) => field === 'url' ? storeUrlProblem(String(value)) : field === 'locations' && !parseBranchAddress(value) ? 'address' : null,
    queue: STORE_QUEUE,
    components: {
        FieldInput: StoreSuggestFieldInput,
        Diff: StoreSuggestionDiff,
        RelatedPicker: StoreDuplicatePicker,
        SubTargetPicker: StoreBranchPicker,
        SubTarget: StoreBranchLabel,
    },
} satisfies FeedbackTarget<StoreEntity>
