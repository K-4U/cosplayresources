<script lang="ts" setup>
import {nextTick, ref, useTemplateRef} from 'vue'
import {useI18n} from 'vue-i18n'
import {NEAR_ME_RADII, useNearMe, type NearMeResult} from '@/modules/stores/composables/useNearMe'

const {t} = useI18n()
const {source, radiusKm, active, clear, useMyLocation, usePostcode} = useNearMe()

const postcode = ref('')
const busy = ref(false)
const problem = ref<NearMeResult | null>(null)
const statusLine = useTemplateRef<HTMLElement>('statusLine')

/** The inputs are replaced by the radius choice: hand the keyboard focus on instead of dropping it. */
async function focusStatus() {
  await nextTick()
  statusLine.value?.focus()
}

async function locate() {
  busy.value = true
  problem.value = null
  const result = await useMyLocation()
  busy.value = false
  if (result === 'ok') void focusStatus()
  else problem.value = result
}

async function submitPostcode() {
  if (!postcode.value.trim()) return
  problem.value = null
  const result = await usePostcode(postcode.value)
  if (result === 'ok') {
    postcode.value = ''
    void focusStatus()
  } else problem.value = result
}

function stop() {
  clear()
  postcode.value = ''
  problem.value = null
}

/** A refused location belongs under the button that asked; a bad postcode under the field. */
const locationProblem = () => problem.value === 'denied' || problem.value === 'unavailable'
</script>

<template>
  <fieldset class="m-0 min-w-0 border-0 p-0">
    <legend class="mb-2 flex items-center gap-1.5 p-0 text-sm">
      <v-icon size="16">mdi:map-marker-radius-outline</v-icon>
      {{ t('stores.nearMe.heading') }}
    </legend>

    <template v-if="!active">
      <p class="m-0 mb-2 text-xs text-medium-emphasis">{{ t('stores.nearMe.privacy') }}</p>
      <v-btn :loading="busy" block prepend-icon="mdi:crosshairs-gps" size="small" @click="locate">{{ t('stores.nearMe.useMyLocation') }}</v-btn>
      <p v-if="problem && locationProblem()" class="m-0 mt-2 text-xs text-error" role="alert">{{ t(`stores.nearMe.problem.${problem}`) }}</p>

      <form class="mt-3" novalidate @submit.prevent="submitPostcode">
        <label class="mb-1 block text-xs font-semibold" for="near-me-postcode">{{ t('stores.nearMe.postcode.label') }}</label>
        <div class="flex gap-2">
          <v-text-field
              id="near-me-postcode"
              v-model="postcode"
              :aria-describedby="problem && !locationProblem() ? 'near-me-problem' : undefined"
              :error="!!problem && !locationProblem()"
              :placeholder="t('stores.nearMe.postcode.placeholder')"
              autocomplete="off"
              class="[&_input]:text-xs"
              density="compact"
              hide-details
              maxlength="7"
              variant="outlined"
          />
          <v-btn :aria-label="t('stores.nearMe.go')" icon="mdi:arrow-right" size="small" type="submit"/>
        </div>
        <p v-if="problem && !locationProblem()" id="near-me-problem" class="m-0 mt-2 text-xs text-error" role="alert">{{ t(`stores.nearMe.problem.${problem}`) }}</p>
      </form>
    </template>

    <template v-else>
      <p ref="statusLine" class="m-0 mb-2 text-xs text-medium-emphasis outline-none" tabindex="-1">
        {{ source === 'geolocation' ? t('stores.nearMe.from.location') : t('stores.nearMe.from.postcode') }}
      </p>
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
