<script lang="ts" setup>
import {ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {NEAR_ME_RADII, useNearMe, type NearMeResult} from '@/modules/stores/composables/useNearMe'

const {t} = useI18n()
const {source, radiusKm, active, clear, useMyLocation, usePostcode} = useNearMe()

const postcode = ref('')
const busy = ref(false)
const problem = ref<NearMeResult | null>(null)

async function locate() {
  busy.value = true
  problem.value = null
  const result = await useMyLocation()
  busy.value = false
  if (result !== 'ok') problem.value = result
}

async function submitPostcode() {
  if (!postcode.value.trim()) return
  problem.value = null
  const result = await usePostcode(postcode.value)
  if (result === 'ok') postcode.value = ''
  else problem.value = result
}

function stop() {
  clear()
  postcode.value = ''
  problem.value = null
}
</script>

<template>
  <fieldset class="m-0 mb-4 min-w-0 border-0 border-b border-dashed border-line-strong p-0 pb-4">
    <legend class="mb-2 flex items-center gap-1.5 p-0 text-xs font-bold tracking-wider text-medium-emphasis uppercase">
      <v-icon size="14">mdi:map-marker-radius-outline</v-icon>
      {{ t('stores.nearMe.heading') }}
    </legend>

    <template v-if="!active">
      <v-btn :loading="busy" block prepend-icon="mdi:crosshairs-gps" size="small" @click="locate">{{ t('stores.nearMe.useMyLocation') }}</v-btn>
      <form class="mt-2 flex gap-2" novalidate @submit.prevent="submitPostcode">
        <v-text-field
            v-model="postcode"
            :aria-label="t('stores.nearMe.postcode.label')"
            :placeholder="t('stores.nearMe.postcode.placeholder')"
            autocomplete="off"
            class="[&_input]:text-xs"
            density="compact"
            hide-details
            maxlength="7"
            variant="outlined"
        />
        <v-btn :aria-label="t('stores.nearMe.go')" icon="mdi:arrow-right" size="small" type="submit"/>
      </form>
      <p v-if="problem" class="m-0 mt-2 text-xs text-error" role="alert">{{ t(`stores.nearMe.problem.${problem}`) }}</p>
      <p class="m-0 mt-2 text-xs text-medium-emphasis">{{ t('stores.nearMe.privacy') }}</p>
    </template>

    <template v-else>
      <p class="m-0 mb-2 text-xs text-medium-emphasis">{{ source === 'geolocation' ? t('stores.nearMe.from.location') : t('stores.nearMe.from.postcode') }}</p>
      <div :aria-label="t('stores.nearMe.radius')" class="flex flex-wrap gap-1.5" role="group">
        <v-chip
            v-for="radius in NEAR_ME_RADII"
            :key="radius"
            :aria-pressed="radiusKm === radius"
            :color="radiusKm === radius ? 'primary' : undefined"
            :variant="radiusKm === radius ? 'flat' : 'outlined'"
            size="small"
            @click="radiusKm = radius"
        >
          {{ t('stores.nearMe.km', {km: radius}) }}
        </v-chip>
      </div>
      <v-btn class="mt-3" prepend-icon="mdi:close" size="x-small" @click="stop">{{ t('stores.nearMe.stop') }}</v-btn>
    </template>
  </fieldset>
</template>
