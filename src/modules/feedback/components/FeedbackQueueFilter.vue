<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import type {QueueKind} from '../composables/useFeedbackQueue'

/**
 * "All" plus one toggle per kind of row with its count (and, when more than one module has a queue, one per module);
 * picking none shows everything, picking several shows those.
 */
const props = defineProps<{
  kindList: QueueKind[]
  moduleList: {id: string; label: string}[]
  total: number
  countOf: (kind: string) => number
  countOfModule: (module: string) => number
}>()

const kinds = defineModel<string[]>('kinds', {required: true})
const modules = defineModel<string[]>('modules', {required: true})

const {t} = useI18n()

const toggle = (list: string[], id: string) => list.includes(id) ? list.filter(item => item !== id) : [...list, id]
</script>

<template>
  <div class="flex flex-col gap-3">
    <div v-if="props.moduleList.length > 1" :aria-label="t('feedback.review.module.filterLabel')" class="flex flex-wrap gap-2" role="group">
      <v-chip
          v-for="module in props.moduleList"
          :key="module.id"
          :aria-pressed="modules.includes(module.id)"
          :prepend-icon="modules.includes(module.id) ? 'mdi:check' : undefined"
          :variant="modules.includes(module.id) ? 'flat' : undefined"
          link
          role="button"
          @click="modules = toggle(modules, module.id)"
      >
        {{ module.label }} <span class="ml-1 font-bold">{{ props.countOfModule(module.id) }}</span>
      </v-chip>
    </div>
    <div :aria-label="t('feedback.review.filterLabel')" class="flex flex-wrap gap-2" role="group">
      <v-chip
          :aria-pressed="!kinds.length"
          :prepend-icon="!kinds.length ? 'mdi:check' : undefined"
          :variant="!kinds.length ? 'flat' : undefined"
          link
          role="button"
          @click="kinds = []"
      >
        {{ t('feedback.review.all') }} <span class="ml-1 font-bold">{{ props.total }}</span>
      </v-chip>
      <v-chip
          v-for="kind in props.kindList"
          :key="kind.id"
          :aria-pressed="kinds.includes(kind.id)"
          :prepend-icon="kinds.includes(kind.id) ? 'mdi:check' : kind.icon"
          :variant="kinds.includes(kind.id) ? 'flat' : undefined"
          link
          role="button"
          @click="kinds = toggle(kinds, kind.id)"
      >
        {{ kind.plural }} <span class="ml-1 font-bold">{{ props.countOf(kind.id) }}</span>
      </v-chip>
    </div>
  </div>
</template>
