<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import EditorSection from '@/components/ui/EditorSection.vue'
import TagPicker from '@/components/ui/TagPicker.vue'
import {useCreateTag} from '@/composables/useCreateTag'
import {useTagUsage} from '@/composables/useTagUsage'
import MarkdownEditor from '@/components/ui/MarkdownEditor.vue'
import DraftPublicationPanel from '@/drafts/components/DraftPublicationPanel.vue'
import DraftStatusLine from '@/drafts/components/DraftStatusLine.vue'
import type {DraftSession} from '@/drafts/useDraftSession'
import StoreOverviewCard from '@/modules/stores/components/StoreOverviewCard.vue'
import StoreOptionChipGroup from '@/modules/stores/components/StoreOptionChipGroup.vue'
import {useStoreFieldOptions} from '@/modules/stores/composables/useStoreFieldOptions'
import type {StoreFormValues} from '@/modules/stores/composables/useStoreForm'

defineProps<{
  cardTitle: string
  /** The store's working copy: drives the status line and the publication card. */
  session: DraftSession
  /** Validation messages by field; only `name`, `tagIds` and `paymentMethods` can fail. */
  errors: Partial<Record<keyof StoreFormValues, string | undefined>>
  /** True while saving: locks the description editor. */
  disabled?: boolean
}>()

const emit = defineEmits<{
  submit: []
  unpublish: []
  discard: []
}>()

const {t} = useI18n()
const {
  priceRangeOptions,
  shippingTimeOptions,
  shipFromOptions,
  paymentMethodOptions,
  customerServiceLanguageOptions,
} = useStoreFieldOptions()

const name = defineModel<string>('name', {required: true})
const tags = defineModel<Schema['StoreTag']['type'][]>('tags', {required: true})
const tagIds = defineModel<string[]>('tagIds', {required: true})
const priceRange = defineModel<string | null>('priceRange', {required: true})
const shippingTime = defineModel<string | null>('shippingTime', {required: true})
const shipFrom = defineModel<string[]>('shipFrom', {required: true})
const paymentMethods = defineModel<string[]>('paymentMethods', {required: true})
const customerServiceLanguages = defineModel<string[]>('customerServiceLanguages', {required: true})
const description = defineModel<string>('description', {required: true})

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
          <EditorSection :title="t('stores.editorBasics')" icon="mdi:store-outline" tape-seed="store-edit-basics">
            <!-- Where the page decides how the address is shown: a locked bar after a lookup, a field when editing. -->
            <slot name="url"/>

            <v-text-field
                v-model="name"
                :error-messages="errors.name"
                :label="`${t('stores.fieldName')} *`"
                hide-details="auto"
                required
                variant="outlined"
                @keydown.enter.prevent="emit('submit')"
            />

            <h3 class="mt-6 mb-1 text-base font-semibold">{{ t('stores.fieldMaterials') }} *</h3>
            <TagPicker
                v-model="tagIds"
                :error="errors.tagIds"
                :hint="t('stores.fieldMaterialsHint')"
                :label="t('stores.fieldMaterials')"
                :options="tags"
                :usage="usage"
                @create="createTag"
            />
          </EditorSection>

          <EditorSection :title="t('stores.fieldLogistics')" icon="mdi:truck-delivery-outline">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <StoreOptionChipGroup
                  v-model="priceRange"
                  :label="t('stores.filterPriceRangeHeading')"
                  :options="priceRangeOptions"
                  icon="mdi:cash-multiple"
              />
              <StoreOptionChipGroup
                  v-model="shippingTime"
                  :label="t('stores.filterShippingTimeHeading')"
                  :options="shippingTimeOptions"
                  icon="mdi:truck-delivery-outline"
              />
              <StoreOptionChipGroup
                  v-model="shipFrom"
                  :label="t('stores.filterShipFromHeading')"
                  :options="shipFromOptions"
                  class="sm:col-span-2"
                  icon="mdi:warehouse"
                  multiple
              />
              <StoreOptionChipGroup
                  v-model="paymentMethods"
                  :error="errors.paymentMethods"
                  :label="`${t('stores.paymentMethodsHeading')} *`"
                  :options="paymentMethodOptions"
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

          <EditorSection :title="t('stores.fieldDescription')" icon="mdi:text-box-edit-outline">
            <MarkdownEditor
                v-model="description"
                :aria-label="t('stores.fieldDescription')"
                :disabled="disabled"
                :placeholder="t('stores.fieldDescriptionHint')"
            />
          </EditorSection>
        </div>

        <!-- Sticky sidebar: the summary and, on wide screens, the save card. -->
        <div class="editor-sidebar">
          <StoreOverviewCard
              :tags="tags"
              :values="{name, tagIds, priceRange, shippingTime, shipFrom, paymentMethods, customerServiceLanguages}"
          />

          <EditorSection :title="t('drafts.publication')" icon="mdi:publish">
            <DraftPublicationPanel :session="session" allow-delete-draft @discard="emit('discard')" @unpublish="emit('unpublish')"/>

            <div class="mt-4 flex flex-col gap-2 max-lg:hidden [&_.v-btn]:w-full" role="group" :aria-label="t('stores.editorSave')">
              <slot name="actions"/>
            </div>
          </EditorSection>
        </div>
      </div>
    </v-form>

    <!-- Phones and tablets: sticks to the bottom of the screen so Save stays reachable. From lg the save card in the sidebar takes over. -->
    <div :aria-label="t('stores.editorSave')" class="editor-action-bar" role="group">
      <v-spacer/>
      <slot name="actions"/>
    </div>
  </div>
</template>
