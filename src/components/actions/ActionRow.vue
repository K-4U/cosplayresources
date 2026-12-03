<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import KeyBadges from '@/components/actions/KeyBadges.vue'
import type {ResolvedAction} from '@/composables/useActionRegistry'

/** One option of the actions list: icon, label, and either the reason it is greyed out or its key. */
defineProps<{
  action: ResolvedAction
  label: string
  /** The option the arrow keys are on (the one Enter runs). */
  active: boolean
  /** Element id, for `aria-activedescendant` on the search field. */
  optionId: string
}>()

defineEmits<{
  run: []
  hover: []
}>()

const {t} = useI18n()
</script>

<template>
  <li
      :id="optionId"
      :aria-disabled="!action.enabled"
      :aria-selected="active"
      :class="[
        active ? 'border-primary/40 bg-primary/10' : 'border-transparent',
        action.enabled ? 'cursor-pointer' : 'cursor-default text-disabled',
      ]"
      class="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm"
      role="option"
      @click="$emit('run')"
      @mousemove="$emit('hover')"
  >
    <v-icon v-if="action.icon" :class="action.enabled ? 'text-primary' : ''" aria-hidden="true" size="20">{{ action.icon }}</v-icon>
    <span class="min-w-0 flex-1 truncate font-semibold">{{ label }}</span>
    <span v-if="!action.enabled && action.disabledReasonKey" class="text-xs text-medium-emphasis">{{ t(action.disabledReasonKey) }}</span>
    <KeyBadges v-else :bindings="action.bindings"/>
  </li>
</template>
