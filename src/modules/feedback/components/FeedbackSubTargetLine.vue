<script lang="ts" setup>
import {getFeedbackTarget} from '../registry'

/** The part of a target a report is about (a store's branch), named by the module, next to the report in any list. Nothing for a report on the target as a whole. */
const props = defineProps<{
  module: string
  subTargetId?: string | null
  /** Whatever the page or the queue loaded for the module's own widgets (the stores: their branches). */
  context?: Record<string, unknown>
}>()

const SubTarget = getFeedbackTarget(props.module).components.SubTarget
</script>

<template>
  <component :is="SubTarget" v-if="subTargetId && SubTarget" :context="context" :sub-target-id="subTargetId"/>
</template>
