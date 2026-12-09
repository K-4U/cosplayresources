<script lang="ts" setup>
import {computed, ref, useTemplateRef} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import WashiTape from '@/components/ui/WashiTape.vue'
import StoreLocationForm from '@/modules/stores/components/StoreLocationForm.vue'
import StoreLocationRow from '@/modules/stores/components/StoreLocationRow.vue'
import {useLocationErrorText, type LocationRecord, type StoreLocations} from '@/modules/stores/composables/useStoreLocations'
import {useNearMe} from '@/modules/stores/composables/useNearMe'
import {useToastStore} from '@/stores/toast'
import {haversineKm} from '@/modules/stores/utils/geo'
import {byCity, isClosedBranch} from '@/modules/stores/utils/location'

const props = defineProps<{
  store: Schema['Store']['type']
  /** The store's shops: the page loads them (its feedback shows them too). */
  shops: StoreLocations
  /** The owner or a moderator: they add a shop at once and can take one off. */
  canManage: boolean
  /** Reporting and suggesting are offered (guests are asked to sign in by the page). */
  canReport: boolean
}>()

const emit = defineEmits<{
  /** A shop is reported: the page opens the report dialog on that branch. */
  report: [locationId: string]
  /** A missing shop is suggested: the page opens the suggestion dialog on its address. */
  suggest: []
}>()

const SHOWN = 3

const {t} = useI18n()
const toast = useToastStore()
const {position, active: nearMe} = useNearMe()
const errorText = useLocationErrorText()

const showAll = ref(false)
const addOpen = ref(false)
const addBusy = ref(false)
const addError = ref('')
const form = useTemplateRef<InstanceType<typeof StoreLocationForm>>('form')

/** The shops a visitor can still go to come first (nearest first while "near me" is on, else by city), the closed ones last. */
const ordered = computed(() => {
  const from = position.value
  const open = props.shops.locations.value.filter(location => !isClosedBranch(location))
  const closed = byCity(props.shops.locations.value.filter(isClosedBranch))
  const ranked = from
      ? open.map(location => ({location, km: haversineKm(from, {lat: location.lat, lng: location.lng}) as number | null})).sort((a, b) => a.km! - b.km!)
      : byCity(open).map(location => ({location, km: null as number | null}))
  return [...ranked, ...closed.map(location => ({location, km: null as number | null}))]
})
const visible = computed(() => showAll.value ? ordered.value : ordered.value.slice(0, SHOWN))
const hidden = computed(() => ordered.value.length - visible.value.length)

async function submitAdd(input: Parameters<StoreLocations['add']>[0]) {
  addBusy.value = true
  addError.value = ''
  try {
    const outcome = await props.shops.add(input)
    if (!outcome.ok) {
      addError.value = errorText(outcome)
      return
    }
    form.value?.reset()
    addOpen.value = false
    toast.success(t('stores.locations.addedApproved'))
  } finally {
    addBusy.value = false
  }
}

async function removeShop(location: LocationRecord) {
  if (!(await props.shops.remove(location.id))) toast.error(t('stores.locations.errors.FAILED'))
}

const hasAny = computed(() => ordered.value.length > 0)
</script>

<template>
  <div class="relative">
    <WashiTape :seed="`${store.id}-shops`" show-from="md"/>
    <v-card class="p-6">
      <div class="flex items-center gap-3">
        <div class="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-background">
          <v-icon color="primary" size="22">mdi:storefront-outline</v-icon>
        </div>
        <div class="min-w-0">
          <h2 class="m-0 text-lg leading-snug font-heading font-bold" id="store-shops-heading">{{ t('stores.locations.card.title') }}</h2>
          <p v-if="hasAny" class="m-0 text-xs text-medium-emphasis">
            {{ nearMe ? t('stores.locations.nearestFirst') : t('stores.locations.count', {count: shops.open.value.length}) }}
          </p>
        </div>
      </div>

      <ul v-if="hasAny" aria-labelledby="store-shops-heading" class="m-0 mt-4 flex list-none flex-col gap-2 p-0">
        <StoreLocationRow
            v-for="{location, km} in visible"
            :key="location.id"
            :distance-km="km"
            :location="location"
            :removable="canManage"
            :reportable="canReport"
            @remove="removeShop(location)"
            @report="emit('report', location.id)"
        />
      </ul>
      <p v-else class="m-0 mt-4 text-sm text-medium-emphasis">{{ t('stores.locations.card.empty') }}</p>

      <v-btn v-if="hidden > 0 || (showAll && ordered.length > SHOWN)" block class="mt-3" size="small" @click="showAll = !showAll">
        {{ showAll ? t('stores.locations.show.fewer') : t('stores.locations.show.all', {count: ordered.length}) }}
      </v-btn>

      <v-btn v-if="canManage" block class="mt-4" prepend-icon="mdi:map-marker-plus-outline" @click="addOpen = true">
        {{ t('stores.locations.add.shop') }}
      </v-btn>
      <v-btn v-else-if="canReport" block class="mt-4" prepend-icon="mdi:map-marker-plus-outline" @click="emit('suggest')">
        {{ t('stores.locations.suggestShop') }}
      </v-btn>
    </v-card>

    <v-dialog v-model="addOpen" max-width="520">
      <v-card class="p-6">
        <h2 class="m-0 mb-1 text-lg font-bold">{{ t('stores.locations.add.shop') }}</h2>
        <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ t('stores.locations.add.hintManage') }}</p>
        <StoreLocationForm ref="form" :busy="addBusy" :error="addError" :submit-label="t('stores.locations.add.button')" @submit="submitAdd"/>
      </v-card>
    </v-dialog>
  </div>
</template>
