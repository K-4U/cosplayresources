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
  /** Drawn inset under the action above it, with a line from it: `first` starts the line, `last` ends it, `only` is both. */
  inset?: 'first' | 'middle' | 'last' | 'only'
}>()

defineEmits<{
  run: []
  hover: []
}>()

const {t} = useI18n()

// The tree line is decoration (aria-hidden by being pseudo-elements): a vertical rule beside the rows and a tick into
// this one, under the icon of the row above.
const INSET_CLASSES =
  'relative ml-11 before:absolute before:-left-[10px] before:w-px before:bg-line-strong before:content-[\'\'] after:absolute after:top-1/2 after:-left-[10px] after:h-px after:w-2.5 after:bg-line-strong after:content-[\'\']'
</script>

<template>
  <li
      :id="optionId"
      :aria-disabled="!action.enabled"
      :aria-selected="active"
      :class="[
        active ? 'border-primary/40 bg-primary/10' : 'border-transparent',
        action.enabled ? 'cursor-pointer' : 'cursor-default text-disabled',
        inset ? INSET_CLASSES : '',
        inset === 'first' || inset === 'only' ? 'before:-top-2' : 'before:top-0',
        inset === 'last' || inset === 'only' ? 'before:bottom-1/2' : 'before:bottom-0',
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
