<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import EditorSection from '@/components/ui/EditorSection.vue'
import TagPicker from '@/components/ui/TagPicker.vue'
import {useCreateTag} from '@/composables/useCreateTag'
import {useTagUsage} from '@/composables/useTagUsage'
import MarkdownEditor from '@/components/ui/MarkdownEditor.vue'
import DraftPublicationPanel from '@/drafts/components/DraftPublicationPanel.vue'
import DraftStatusLine from '@/drafts/components/DraftStatusLine.vue'
import type {UnpublishOptions} from '@/drafts/DraftEntity'
import type {DraftSession} from '@/drafts/useDraftSession'
import StoreLocationsSection from '@/modules/stores/components/StoreLocationsSection.vue'
import StoreOverviewCard from '@/modules/stores/components/StoreOverviewCard.vue'
import StoreOptionChipGroup from '@/modules/stores/components/StoreOptionChipGroup.vue'
import {PHYSICAL_PAYMENT_VALUES, useStoreFieldOptions} from '@/modules/stores/composables/useStoreFieldOptions'
import type {StoreFormValues} from '@/modules/stores/composables/useStoreForm'
import {openLocations, type LocationRecord, type NewLocation} from '@/modules/stores/composables/useStoreLocations'

const props = defineProps<{
  cardTitle: string
  /** The store has a website: only then are shipping time and shipping origin asked. */
  hasUrl: boolean
  /** The shops of the store. */
  locations: LocationRecord[]
  locationBusy?: boolean
  /** What the server refused when a shop was added, worded for the person. */
  locationError?: string
  /** The store's working copy: drives the status line and the publication card. */
  session: DraftSession
  /** Validation messages by field; only `name`, `tagIds` and `paymentMethods` can fail. */
  errors: Partial<Record<keyof StoreFormValues, string | undefined>>
  /** True while saving: locks the description editor. */
  disabled?: boolean
  /** Unpublishing asks WHY (a moderator taking somebody else's store offline): the reasons to pick from. The owner passes none. */
  unpublishReasons?: readonly string[]
}>()

const emit = defineEmits<{
  submit: []
  unpublish: [options?: UnpublishOptions]
  discard: []
  addLocation: [location: NewLocation]
  removeLocation: [id: string]
}>()

const {t} = useI18n()
const {
  priceRangeOptions,
  shippingTimeOptions,
  shipFromOptions,
  paymentMethodOptions,
  customerServiceLanguageOptions,
} = useStoreFieldOptions()

/** The words for one unpublish reason (the moderator's pick, shown to the owner in a banner). */
const unpublishReasonKey = (reason: string) => `stores.feedback.unpublishReasons.${reason}`

const name = defineModel<string>('name', {required: true})
const tags = defineModel<Schema['StoreTag']['type'][]>('tags', {required: true})
const tagIds = defineModel<string[]>('tagIds', {required: true})
const priceRange = defineModel<string | null>('priceRange', {required: true})
const shippingTime = defineModel<string | null>('shippingTime', {required: true})
const shipFrom = defineModel<string[]>('shipFrom', {required: true})
const paymentMethods = defineModel<string[]>('paymentMethods', {required: true})
const customerServiceLanguages = defineModel<string[]>('customerServiceLanguages', {required: true})
const description = defineModel<string>('description', {required: true})

/** The shops a visitor can still go to: a closed one does not make the store a physical one. */
const openShops = computed(() => openLocations(props.locations).length)

/** Paying in a shop (card, cash) is only offered to a store that has one, or that already answered it. */
const visiblePaymentOptions = computed(() => paymentMethodOptions.value.filter(option =>
  !PHYSICAL_PAYMENT_VALUES.includes(option.value) || openShops.value > 0 || paymentMethods.value.includes(option.value)))

const {usage} = useTagUsage('Store')
const {createTag} = useCreateTag('StoreTag', tags, tagIds)
</script>

<template>
  <!-- Fills the page container, as wide as the breadcrumbs. From lg: the form on the left, a sticky summary and save card on the right. -->
  <div>
    <header class="mb-6 flex flex-wrap items-start justify-between gap-3">
      <h1 class="m-0 text-3xl leading-tight font-bold break-words md:text-4xl">{{ cardTitle }}</h1>
      <DraftStatusLine :session="session"/>
    </header>

    <v-form>
      <div class="editor-layout">
        <div class="editor-main">
          <EditorSection :title="t('stores.editor.basics')" icon="mdi:store-outline" tape-seed="store-edit-basics">
            <!-- Where the page decides how the address is shown: a locked bar after a lookup, a field when editing. -->
            <slot name="url"/>

            <v-text-field
                v-model="name"
                :error-messages="errors.name"
                :label="`${t('stores.field.name')} *`"
                hide-details="auto"
                required
                variant="outlined"
                @keydown.enter.prevent="emit('submit')"
            />

            <h3 class="mt-6 mb-1 text-base font-semibold">{{ t('stores.field.materials.label') }} *</h3>
            <TagPicker
                v-model="tagIds"
                :error="errors.tagIds"
                :hint="t('stores.field.materials.hint')"
                :label="t('stores.field.materials.label')"
                :options="tags"
                :usage="usage"
                @create="createTag"
            />
          </EditorSection>

          <StoreLocationsSection
              :busy="locationBusy"
              :error="locationError"
              :locations="locations"
              :ready="!!name.trim()"
              :url-error="errors.url"
              @add="emit('addLocation', $event)"
              @remove="emit('removeLocation', $event)"
          />

          <EditorSection :title="t('stores.field.logistics')" icon="mdi:truck-delivery-outline">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <StoreOptionChipGroup
                  v-model="priceRange"
                  :label="t('stores.filter.price.range.heading')"
                  :options="priceRangeOptions"
                  icon="mdi:cash-multiple"
              />
              <StoreOptionChipGroup
                  v-if="hasUrl"
                  v-model="shippingTime"
                  :label="t('stores.filter.shipping.time.heading')"
                  :options="shippingTimeOptions"
                  icon="mdi:truck-delivery-outline"
              />
              <StoreOptionChipGroup
                  v-if="hasUrl"
                  v-model="shipFrom"
                  :label="t('stores.filter.ship.from.heading')"
                  :options="shipFromOptions"
                  class="sm:col-span-2"
                  icon="mdi:warehouse"
                  multiple
              />
              <StoreOptionChipGroup
                  v-model="paymentMethods"
                  :error="errors.paymentMethods"
                  :label="`${t('stores.payment.methodsHeading')} *`"
                  :options="visiblePaymentOptions"
                  icon="mdi:credit-card-outline"
                  multiple
              />
              <StoreOptionChipGroup
                  v-model="customerServiceLanguages"
                  :label="t('stores.customerServiceLanguagesHeading')"
                  :options="customerServiceLanguageOptions"
                  icon="mdi:translate"
                  multiple
              />
            </div>
          </EditorSection>

          <EditorSection :title="t('stores.field.description.label')" icon="mdi:text-box-edit-outline">
            <MarkdownEditor
                v-model="description"
                :aria-label="t('stores.field.description.label')"
                :disabled="disabled"
                :placeholder="t('stores.field.description.hint')"
            />
          </EditorSection>
        </div>

        <!-- Sticky sidebar: the summary and, on wide screens, the save card. -->
        <div class="editor-sidebar">
          <StoreOverviewCard
              :tags="tags"
              :has-url="hasUrl"
              :locations="openShops"
              :values="{name, tagIds, priceRange, shippingTime, shipFrom, paymentMethods, customerServiceLanguages}"
          />

          <EditorSection :title="t('drafts.publication')" icon="mdi:publish">
            <DraftPublicationPanel
                :session="session"
                :unpublish-reason-key="unpublishReasonKey"
                :unpublish-reasons="unpublishReasons"
                allow-delete-draft
                @discard="emit('discard')"
                @unpublish="emit('unpublish', $event)"
            />

            <div class="mt-4 flex flex-col gap-2 max-lg:hidden [&_.v-btn]:w-full" role="group" :aria-label="t('stores.editor.save')">
              <slot name="actions"/>
            </div>
          </EditorSection>
        </div>
      </div>
    </v-form>

    <!-- Phones and tablets: sticks to the bottom of the screen so Save stays reachable. From lg the save card in the sidebar takes over. -->
    <div :aria-label="t('stores.editor.save')" class="editor-action-bar" role="group">
      <v-spacer/>
      <slot name="actions"/>
    </div>
  </div>
</template>
