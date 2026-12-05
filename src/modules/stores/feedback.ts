import type {FeedbackTarget} from '@/modules/feedback/types'
import StoreDuplicatePicker from './components/StoreDuplicatePicker.vue'
import StoreSuggestFieldInput from './components/StoreSuggestFieldInput.vue'
import StoreSuggestionDiff from './components/StoreSuggestionDiff.vue'
import {cleanSuggestionValue, DECLINE_REASONS, isOneOf, readSuggestionValue} from '../feedback/core'
import {FIELD_SPECS, REPORT_REASONS, STORE_UNPUBLISH_REASONS, SUGGESTIBLE_FIELDS} from './storeOptions'
import {STORE_QUEUE} from './composables/storeQueue'
import {STORES_MODULE_KEY} from './settings'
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
} as const

/**
 * What a store is reported and edited for (`AppModule.feedbackTarget`): the reasons and fields come from `storeOptions.ts`,
 * the same file the `feedback` Lambda's store adapter reads. Its words live under `stores.feedback.*`.
 */
export const STORE_FEEDBACK_TARGET = {
    module: STORES_MODULE_KEY,
    textKey: 'stores',
    eventPrefix: 'store',
    reasons: REPORT_REASONS,
    relatedReason: 'duplicate',
    takesOfflineReasons: ['duplicate', 'scam'],
    unpublishReasons: STORE_UNPUBLISH_REASONS,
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
    // A store without a website has no shipping to describe (the editor hides them too).
    availableFields: store => SUGGESTIBLE_FIELDS.filter(field => store.url || (field !== 'shippingTime' && field !== 'shipFrom')),
    // An address gets its `https://` like in the editor.
    prepareValue: (field, value) => field === 'url' && typeof value === 'string' && value.trim() ? normalizeStoreUrl(value) : value,
    valueProblem: (field, value) => field === 'url' ? storeUrlProblem(String(value)) : null,
    queue: STORE_QUEUE,
    components: {
        FieldInput: StoreSuggestFieldInput,
        Diff: StoreSuggestionDiff,
        RelatedPicker: StoreDuplicatePicker,
    },
} satisfies FeedbackTarget<StoreEntity>
