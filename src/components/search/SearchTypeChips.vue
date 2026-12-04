<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {allCountLabel, groupCountLabel, type SearchGroup, type SearchType} from '@/utils/search'

/** "All" and one chip per type that has hits, each with its count (plus the picked type, even when it has none). */
const props = defineProps<{
  groups: SearchGroup[]
  /** The picked type, or null for "all". */
  active: SearchType | null
}>()

const emit = defineEmits<{
  select: [type: SearchType | null]
}>()

const {t} = useI18n()

const allLabel = computed(() => allCountLabel(props.groups))
const shown = computed(() => props.groups.filter((group) => group.hits.length > 0 || props.active === group.type))
</script>

<template>
  <div :aria-label="t('search.chipsLabel')" class="flex flex-wrap gap-2" role="group">
    <v-chip
        :aria-pressed="active === null"
        :variant="active === null ? 'flat' : undefined"
        link
        role="button"
        @click="emit('select', null)"
    >
      {{ t('search.all') }} <span class="ml-1 font-bold">{{ allLabel }}</span>
    </v-chip>
    <v-chip
        v-for="group in shown"
        :key="group.type"
        :aria-pressed="active === group.type"
        :variant="active === group.type ? 'flat' : undefined"
        link
        role="button"
        @click="emit('select', group.type as SearchType)"
    >
      {{ t(`search.types.${group.type}`) }} <span class="ml-1 font-bold">{{ groupCountLabel(group) }}</span>
    </v-chip>
  </div>
</template>
