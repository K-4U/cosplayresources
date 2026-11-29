<script setup lang="ts">
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import WashiTape from '@/components/ui/WashiTape.vue'
import {useStoreFieldOptions} from '@/modules/stores/composables/useStoreFieldOptions'
import {storeDomain} from '@/modules/stores/utils/storeDomain'

const props = defineProps<{
  store: Schema['Store']['type']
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
    {key: 'shipFrom', label: t('stores.filterShipFromHeading'), value: shipFrom.join(', ')},
    {key: 'payment', label: t('stores.paymentMethodsHeading'), value: payment.join(', ')},
    {key: 'languages', label: t('stores.customerServiceLanguagesHeading'), value: languages.join(', ')},
    {key: 'shipping', label: t('stores.filterShippingTimeHeading'), value: shipping?.label ?? ''},
    {key: 'price', label: t('stores.filterPriceRangeHeading'), value: price?.label ?? ''},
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
        {{ t('stores.visitDomain', {domain}) }}
      </v-btn>
    </v-card>
  </div>
</template>
