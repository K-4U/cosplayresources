<script setup lang="ts">
import {computed} from 'vue'

const props = defineProps<{
  facetId: string
  heading: string
  headingIcon?: string
  collapsed: boolean
}>()

const emit = defineEmits<{
  toggle: []
}>()

const idBase = computed(() => `facet-${props.facetId}`)
const headingId = computed(() => `${idBase.value}-heading`)
const panelId = computed(() => `${idBase.value}-panel`)
</script>

<template>
  <section :aria-labelledby="headingId" class="border-t border-dashed border-line-strong py-3 first:border-t-0">
    <button
        :aria-expanded="!collapsed"
        :aria-controls="panelId"
        class="m-0 mb-2 flex w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-inherit"
        type="button"
        @click="emit('toggle')"
    >
      <v-icon size="16">{{ collapsed ? 'mdi:chevron-right' : 'mdi:chevron-down' }}</v-icon>
      <v-icon v-if="headingIcon" size="14">{{ headingIcon }}</v-icon>
      <h3 :id="headingId" class="m-0 font-sans! text-[11px] font-bold tracking-wider text-medium-emphasis uppercase">{{ heading }}</h3>
    </button>

    <slot :collapsed="collapsed" :id-base="idBase" :panel-id="panelId"/>
  </section>
</template>
