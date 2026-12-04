<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {AddressLike} from '@/modules/stores/utils/location'
import {cityLine, locationTitle, mapsUrl, streetLine} from '@/modules/stores/utils/location'
import {formatKm} from '@/modules/stores/utils/geo'

const props = defineProps<{
  location: AddressLike
  /** Distance from the visitor, only while "near me" is on. */
  distanceKm?: number | null
  /** Owners and moderators can take a shop off. */
  removable?: boolean
  /** Signed-in visitors can report a shop that has closed or has a wrong address. */
  reportable?: boolean
}>()

const emit = defineEmits<{ remove: []; report: [] }>()

const {t} = useI18n()
const distance = computed(() => {
  if (props.distanceKm == null) return null
  const {under1, value} = formatKm(props.distanceKm)
  return under1 ? t('stores.nearMe.under1km') : t('stores.nearMe.km', {km: value})
})
</script>

<template>
  <li class="flex items-start gap-3 rounded-lg border border-line bg-background/40 p-3">
    <v-icon class="mt-0.5 shrink-0" color="primary" size="20">mdi:map-marker-outline</v-icon>

    <div class="min-w-0 grow">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 class="m-0 text-sm leading-snug font-bold">{{ locationTitle(location) }}</h3>
        <span v-if="distance" class="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary-darken-1">{{ distance }}</span>
      </div>
      <p class="m-0 text-xs text-medium-emphasis">{{ streetLine(location) }}</p>
      <p class="m-0 text-xs text-medium-emphasis">{{ cityLine(location) }}</p>
      <a
          :href="mapsUrl(location)"
          class="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary underline underline-offset-2"
          rel="noopener noreferrer"
          target="_blank"
      >
        {{ t('stores.locations.openInMaps') }}
        <v-icon size="13">mdi:open-in-new</v-icon>
      </a>
    </div>

    <div v-if="removable || reportable" class="flex shrink-0 items-center">
      <v-btn
          v-if="reportable"
          :aria-label="t('stores.locations.report', {name: locationTitle(location)})"
          color="medium-emphasis"
          icon="mdi:flag-outline"
          size="x-small"
          variant="text"
          @click="emit('report')"
      />
      <v-btn
          v-if="removable"
          :aria-label="t('stores.locations.remove', {name: locationTitle(location)})"
          color="error"
          icon="mdi:delete-outline"
          size="x-small"
          variant="text"
          @click="emit('remove')"
      />
    </div>
  </li>
</template>
