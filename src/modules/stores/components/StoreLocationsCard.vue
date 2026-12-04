<script lang="ts" setup>
import {computed, onMounted, ref, useTemplateRef, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import WashiTape from '@/components/ui/WashiTape.vue'
import FlagLocationDialog from '@/modules/stores/components/FlagLocationDialog.vue'
import StoreLocationForm from '@/modules/stores/components/StoreLocationForm.vue'
import StoreLocationRow from '@/modules/stores/components/StoreLocationRow.vue'
import {useLocationErrorText, useStoreLocations, type LocationRecord} from '@/modules/stores/composables/useStoreLocations'
import {useNearMe} from '@/modules/stores/composables/useNearMe'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'
import {haversineKm} from '@/modules/stores/utils/geo'
import {byCity, cityLine, locationTitle, streetLine} from '@/modules/stores/utils/location'

const props = defineProps<{
  store: Schema['Store']['type']
  /** The owner or a moderator: their suggestions are approved at once and they can take a shop off. */
  canManage: boolean
}>()

const SHOWN = 3

const {t} = useI18n()
const toast = useToastStore()
const {user} = useAuth()
const {position, active: nearMe} = useNearMe()
const errorText = useLocationErrorText()
const shops = useStoreLocations(() => props.store.id)

const showAll = ref(false)
const addOpen = ref(false)
const addBusy = ref(false)
const addError = ref('')
const form = useTemplateRef<InstanceType<typeof StoreLocationForm>>('form')
const flagging = ref<LocationRecord | null>(null)
const flagBusy = ref(false)
const flagError = ref('')

/** Nearest first while "near me" is on, else the store's own city order. */
const ordered = computed(() => {
  const from = position.value
  if (!from) return byCity(shops.locations.value).map(location => ({location, km: null as number | null}))
  return shops.locations.value
      .map(location => ({location, km: haversineKm(from, {lat: location.lat, lng: location.lng})}))
      .sort((a, b) => a.km - b.km)
})
const visible = computed(() => showAll.value ? ordered.value : ordered.value.slice(0, SHOWN))
const hidden = computed(() => ordered.value.length - visible.value.length)

async function submitAdd(input: Parameters<typeof shops.add>[0]) {
  addBusy.value = true
  addError.value = ''
  try {
    const outcome = await shops.add(input)
    if (!outcome.ok) {
      addError.value = errorText(outcome)
      return
    }
    form.value?.reset()
    addOpen.value = false
    toast.success(outcome.kind === 'approved' ? t('stores.locations.addedApproved') : t('stores.locations.addedPending'))
  } finally {
    addBusy.value = false
  }
}

async function submitFlag(reason: string, note: string) {
  if (!flagging.value) return
  flagBusy.value = true
  flagError.value = ''
  try {
    const outcome = await shops.flag(flagging.value.id, reason, note)
    if (!outcome.ok) {
      flagError.value = errorText(outcome)
      return
    }
    flagging.value = null
    toast.success(t('stores.locations.reportThanks'))
  } finally {
    flagBusy.value = false
  }
}

async function removeShop(location: LocationRecord) {
  if (!(await shops.remove(location.id))) toast.error(t('stores.locations.errors.FAILED'))
}

async function dismiss(id: string) {
  await shops.dismissSuggestion(id)
}

watch(() => props.store.id, () => void shops.load())
onMounted(() => void shops.load())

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
          <h2 class="m-0 text-lg leading-snug font-heading font-bold" id="store-shops-heading">{{ t('stores.locations.cardTitle') }}</h2>
          <p v-if="hasAny" class="m-0 text-xs text-medium-emphasis">
            {{ nearMe ? t('stores.locations.nearestFirst') : t('stores.locations.count', {count: ordered.length}) }}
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
            :reportable="!!user"
            @remove="removeShop(location)"
            @report="flagging = location; flagError = ''"
        />
      </ul>
      <p v-else class="m-0 mt-4 text-sm text-medium-emphasis">{{ t('stores.locations.cardEmpty') }}</p>

      <v-btn v-if="hidden > 0 || (showAll && ordered.length > SHOWN)" block class="mt-3" size="small" @click="showAll = !showAll">
        {{ showAll ? t('stores.locations.showFewer') : t('stores.locations.showAll', {count: ordered.length}) }}
      </v-btn>

      <!-- The viewer's own suggestions: waiting, or turned down with the reason. -->
      <ul v-if="shops.mySuggestions.value.length" class="m-0 mt-4 flex list-none flex-col gap-2 border-t-2 border-dashed border-line p-0 pt-4">
        <li
            v-for="suggestion in shops.mySuggestions.value"
            :key="suggestion.id"
            :class="suggestion.status === 'rejected' ? 'border-error/35' : 'border-warning/50'"
            class="flex items-start gap-2 rounded-lg border border-dashed bg-background/40 p-3 text-xs"
        >
          <v-icon :color="suggestion.status === 'rejected' ? 'error' : 'warning'" class="mt-0.5" size="16">
            {{ suggestion.status === 'rejected' ? 'mdi:close-circle-outline' : 'mdi:clock-outline' }}
          </v-icon>
          <div class="min-w-0 grow">
            <p class="m-0 font-semibold">{{ locationTitle(suggestion) }} · {{ streetLine(suggestion) }}</p>
            <p class="m-0 text-medium-emphasis">{{ cityLine(suggestion) }}</p>
            <p class="m-0 mt-1">
              <template v-if="suggestion.status === 'rejected'">
                {{ t('stores.locations.rejected', {reason: t(`stores.locations.rejectReasons.${suggestion.rejectReason ?? 'other'}`)}) }}
                <template v-if="suggestion.rejectNote"> {{ suggestion.rejectNote }}</template>
              </template>
              <template v-else>{{ t('stores.locations.pending') }}</template>
            </p>
          </div>
          <v-btn
              :aria-label="t('stores.locations.dismissSuggestion')"
              color="medium-emphasis"
              icon="mdi:close"
              size="x-small"
              variant="text"
              @click="dismiss(suggestion.id)"
          />
        </li>
      </ul>

      <v-btn
          v-if="user"
          block
          class="mt-4"
          prepend-icon="mdi:map-marker-plus-outline"
          @click="addOpen = true"
      >
        {{ canManage ? t('stores.locations.addShop') : t('stores.locations.suggestShop') }}
      </v-btn>
    </v-card>

    <v-dialog v-model="addOpen" max-width="520">
      <v-card class="p-6">
        <h2 class="m-0 mb-1 text-lg font-bold">{{ canManage ? t('stores.locations.addShop') : t('stores.locations.suggestShop') }}</h2>
        <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ canManage ? t('stores.locations.addHintManage') : t('stores.locations.suggestHint') }}</p>
        <StoreLocationForm
            ref="form"
            :busy="addBusy"
            :error="addError"
            :submit-label="canManage ? t('stores.locations.addButton') : t('stores.locations.suggestButton')"
            @submit="submitAdd"
        />
      </v-card>
    </v-dialog>

    <FlagLocationDialog
        :model-value="!!flagging"
        :busy="flagBusy"
        :error="flagError"
        :name="flagging ? locationTitle(flagging) : ''"
        @submit="submitFlag"
        @update:model-value="flagging = null"
    />
  </div>
</template>
