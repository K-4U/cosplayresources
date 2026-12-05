<script lang="ts" setup>
import SelectableOptionCard from '@/components/ui/SelectableOptionCard.vue'
import {useFeedbackText} from '../composables/useFeedbackText'
import type {FeedbackTarget} from '../types'

const props = defineProps<{
  fields: readonly string[]
  target: FeedbackTarget
}>()
const emit = defineEmits<{ pick: [field: string] }>()

const {ft} = useFeedbackText(() => props.target)
</script>

<template>
  <div :aria-label="ft('suggest.pickField')" class="grid grid-cols-2 gap-3 sm:grid-cols-3" role="group">
    <SelectableOptionCard
        v-for="field in fields"
        :key="field"
        :icon="target.fieldIcons[field]"
        :selected="false"
        :title="ft(`fields.${field}`)"
        :icon-size="26"
        role="button"
        @select="emit('pick', field)"
    />
  </div>
</template>
