<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {LocationRecord} from '@/modules/stores/composables/useStoreLocations'
import {cityLine, isClosedBranch, streetLine} from '@/modules/stores/utils/location'
import StoreBranchClosedPill from './StoreBranchClosedPill.vue'

/**
 * Names the branch a report is about, next to the report (`FeedbackTarget.components.SubTarget`): its address, a closed
 * pill when it is closed, or a short note when it is not there any more. The branches come from the page or the queue
 * (`context.locations`, by id).
 */
const props = defineProps<{
  subTargetId: string
  context?: { locations?: ReadonlyMap<string, LocationRecord> }
}>()

const {t} = useI18n()
const branch = computed(() => props.context?.locations?.get(props.subTargetId))
</script>

<template>
  <p class="m-0 flex flex-wrap items-center gap-x-2 gap-y-1" data-testid="report-branch">
    <v-icon aria-hidden="true" size="15">mdi:map-marker-outline</v-icon>
    <span class="font-medium">{{ t('stores.feedback.branch.label') }}</span>
    <template v-if="branch">
      <span>{{ streetLine(branch) }}, {{ cityLine(branch) }}</span>
      <StoreBranchClosedPill v-if="isClosedBranch(branch)"/>
    </template>
    <span v-else class="text-medium-emphasis">{{ t('stores.feedback.branch.gone') }}</span>
  </p>
</template>
