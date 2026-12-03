<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {formatBinding, type KeyBinding} from '@/composables/actionKeys'

/** The keys of an action as small caps (`⌘` `S`). Shows the first key; `all` shows every alternative ("Ctrl K or ."). */
const props = defineProps<{
  bindings: KeyBinding[]
  all?: boolean
}>()

const {t} = useI18n()
const shown = computed(() => (props.all ? props.bindings : props.bindings.slice(0, 1)).map((binding) => formatBinding(binding)))
</script>

<template>
  <span v-if="shown.length" class="inline-flex shrink-0 items-center gap-1.5">
    <template v-for="(caps, index) in shown" :key="index">
      <span v-if="index > 0" class="text-xs text-medium-emphasis">{{ t('actions.or') }}</span>
      <span class="inline-flex gap-0.5">
        <kbd
            v-for="cap in caps"
            :key="cap"
            class="inline-flex min-w-6 items-center justify-center rounded-md border border-line-strong bg-background px-1.5 py-0.5 font-sans text-xs font-semibold text-medium-emphasis"
        >{{ cap }}</kbd>
      </span>
    </template>
  </span>
</template>
