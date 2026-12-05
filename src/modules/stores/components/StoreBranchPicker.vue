<script lang="ts" setup>
import {computed, onMounted} from 'vue'
import {useI18n} from 'vue-i18n'
import {openLocations, useStoreLocations} from '@/modules/stores/composables/useStoreLocations'
import {byCity, cityLine, streetLine} from '@/modules/stores/utils/location'

/**
 * Which shop of the store a report is about (`FeedbackTarget.components.SubTargetPicker`): the shops a visitor can still go
 * to, one to pick. Read when the picker appears (the person chose a reason about a shop), not with the page.
 */
const props = defineProps<{
  /** The store being reported. */
  targetId: string
}>()

/** The id of the shop (`Location`) the report is about. */
const selected = defineModel<string | null>({default: null})

const {t} = useI18n()
const shops = useStoreLocations(() => props.targetId)
const options = computed(() => byCity(openLocations(shops.locations.value)))

onMounted(() => void shops.load())
</script>

<template>
  <fieldset class="m-0 mb-3 min-w-0 border-0 p-0">
    <legend class="mb-1 p-0 text-sm font-bold">{{ t('stores.feedback.branch.pick') }} *</legend>
    <p v-if="shops.loading.value" class="m-0 text-sm text-medium-emphasis">{{ t('stores.locations.lookingUp') }}</p>
    <p v-else-if="shops.loadFailed.value" class="m-0 text-sm text-error" role="alert">{{ t('stores.feedback.branch.loadFailed') }}</p>
    <p v-else-if="!options.length" class="m-0 text-sm text-medium-emphasis">{{ t('stores.feedback.branch.none') }}</p>
    <v-radio-group v-else v-model="selected" :aria-label="t('stores.feedback.branch.pick')" density="compact" hide-details>
      <v-radio v-for="location in options" :key="location.id" :label="`${streetLine(location)}, ${cityLine(location)}`" :value="location.id"/>
    </v-radio-group>
  </fieldset>
</template>
