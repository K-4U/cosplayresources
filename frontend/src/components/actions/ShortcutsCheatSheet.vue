<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import KeyBadges from '@/components/actions/KeyBadges.vue'
import type {ActionGroup, ResolvedAction} from '@/composables/useActionRegistry'

/** Every action that has a key, by group, read from the same list as the actions dialog so the two never differ. */
const props = defineProps<{
  actions: ResolvedAction[]
}>()

defineEmits<{
  back: []
}>()

const {t} = useI18n()

const GROUPS: ActionGroup[] = ['page', 'go', 'app']
const sections = computed(() => GROUPS
  .map((group) => ({group, items: props.actions.filter((action) => action.group === group && action.bindings.length > 0)}))
  .filter((section) => section.items.length > 0))
</script>

<template>
  <div class="p-6">
    <div class="mb-4 flex items-center gap-2">
      <h2 class="m-0 flex-1 text-[22px] leading-7 font-heading font-bold">{{ t('actions.shortcuts.title') }}</h2>
      <v-btn prepend-icon="mdi:arrow-left" size="small" @click="$emit('back')">{{ t('actions.shortcuts.back') }}</v-btn>
    </div>

    <div class="max-h-[min(60vh,28rem)] overflow-y-auto">
      <section v-for="section in sections" :key="section.group" :aria-labelledby="`shortcuts-group-${section.group}`" class="mb-4">
        <h3 :id="`shortcuts-group-${section.group}`" class="m-0 mb-1 text-xs font-bold tracking-wider text-medium-emphasis uppercase font-sans">
          {{ t(`actions.groups.${section.group}`) }}
        </h3>
        <dl class="m-0 border-t-2 border-dashed border-line">
          <div v-for="action in section.items" :key="action.id" class="flex items-center justify-between gap-4 border-b border-line/60 py-2 text-sm">
            <dt class="font-semibold">{{ t(action.labelKey, action.labelParams ?? {}) }}</dt>
            <dd class="m-0"><KeyBadges :bindings="action.bindings" all/></dd>
          </div>
        </dl>
      </section>
    </div>

    <p class="m-0 mt-2 text-xs text-medium-emphasis">{{ t('actions.shortcuts.note') }}</p>
  </div>
</template>
