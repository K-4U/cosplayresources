<script setup lang="ts">
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import WashiTape from '@/components/ui/WashiTape.vue'
import {useStoreFieldOptions} from '@/modules/stores/composables/useStoreFieldOptions'
import {storeDomain} from '@/modules/stores/utils/storeDomain'

const props = defineProps<{
  store: Schema['Store']['type']
  /** Offer "Report" and "Suggest a change" (a store that is not published has nobody to tell). */
  feedbackActions?: boolean
}>()

const emit = defineEmits<{
  report: []
  suggest: []
}>()

const {t} = useI18n()
const {
  priceRangeOptions,
  shippingTimeOptions,
  shipFromOptions,
  paymentMethodOptions,
  customerServiceLanguageOptions,
} = useStoreFieldOptions()

const domain = computed(() => storeDomain(props.store.url))

/** Option labels for the stored values, skipping anything unknown. */
function labelsOf(values: readonly (string | null)[] | null | undefined, options: {value: string; label: string}[]) {
  return (Array.isArray(values) ? values : [])
      .map(value => options.find(option => option.value === value)?.label)
      .filter((label): label is string => !!label)
}

/** Only the facts this store actually has. */
const facts = computed(() => {
  const price = priceRangeOptions.value.find(option => option.value === props.store.priceRange)
  const shipping = shippingTimeOptions.value.find(option => option.value === props.store.shippingTime)
  const shipFrom = (Array.isArray(props.store.shipFrom) ? props.store.shipFrom : [])
      .map(value => shipFromOptions.value.find(option => option.value === value)?.label)
      .filter((label): label is string => !!label)

  const payment = labelsOf(props.store.paymentMethods, paymentMethodOptions.value)
  const languages = labelsOf(props.store.customerServiceLanguages, customerServiceLanguageOptions.value)

  return [
    {key: 'shipFrom', label: t('stores.filter.ship.from.heading'), value: shipFrom.join(', ')},
    {key: 'payment', label: t('stores.payment.methodsHeading'), value: payment.join(', ')},
    {key: 'languages', label: t('stores.customerServiceLanguagesHeading'), value: languages.join(', ')},
    {key: 'shipping', label: t('stores.filter.shipping.time.heading'), value: shipping?.label ?? ''},
    {key: 'price', label: t('stores.filter.price.range.heading'), value: price?.label ?? ''},
  ].filter(fact => fact.value)
})
</script>

<template>
  <!-- Tape sits outside the card: v-card clips its overflow, so tape inside it would be cut off. -->
  <div class="relative">
    <WashiTape :seed="`${store.id}-details`" show-from="md"/>
    <v-card class="p-6">
      <div class="flex items-center gap-3.5">
        <div class="flex size-12 shrink-0 items-center justify-center rounded-lg border border-line bg-background">
          <img
              v-if="store.faviconUrl"
              :alt="store.name ?? ''"
              :src="store.faviconUrl"
              class="size-6 object-contain"
              @error="($event.target as HTMLImageElement).style.display = 'none'"
          />
          <v-icon v-else color="primary" size="24">mdi:storefront-outline</v-icon>
        </div>
        <div class="min-w-0">
          <h2 class="m-0 truncate text-lg leading-snug font-heading font-bold">{{ store.name }}</h2>
          <p v-if="domain" class="m-0 truncate text-xs text-medium-emphasis">{{ domain }}</p>
        </div>
      </div>

      <template v-if="facts.length">
        <div class="my-4 border-t-2 border-dashed border-line"/>
        <dl class="m-0 flex flex-col gap-2.5 text-xs">
          <div v-for="fact in facts" :key="fact.key" class="flex items-center justify-between gap-3 py-0.5">
            <dt class="text-medium-emphasis">{{ fact.label }}</dt>
            <dd class="m-0 text-right font-semibold">{{ fact.value }}</dd>
          </div>
        </dl>
      </template>

      <v-btn
          v-if="store.url"
          :href="store.url"
          append-icon="mdi:open-in-new"
          block
          class="mt-6"
          color="primary"
          rel="noopener noreferrer"
          target="_blank"
      >
        {{ t('stores.visit.domain', {domain}) }}
      </v-btn>

      <!-- Quiet on purpose: Visit is the one main action of this card. `data-feedback-actions` is where a closed dialog returns the focus. -->
      <div v-if="feedbackActions" class="mt-4 flex flex-wrap justify-center gap-x-2 border-t border-line pt-3" data-feedback-actions>
        <v-btn prepend-icon="mdi:flag-outline" size="small" variant="text" @click="emit('report')">{{ t('stores.feedback.actions.report') }}</v-btn>
        <v-btn prepend-icon="mdi:pencil-outline" size="small" variant="text" @click="emit('suggest')">{{ t('stores.feedback.actions.suggest') }}</v-btn>
      </div>
    </v-card>
  </div>
</template>
