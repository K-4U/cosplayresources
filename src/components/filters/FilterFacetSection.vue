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
  <section :aria-labelledby="headingId" class="py-4 border-b border-dashed border-line-strong last-of-type:border-b-0">
    <button
        :aria-expanded="!collapsed"
        :aria-controls="panelId"
        class="flex items-center gap-1 w-full bg-transparent border-0 p-0 m-0 mb-2 cursor-pointer text-inherit text-left"
        type="button"
        @click="emit('toggle')"
    >
      <v-icon size="18">{{ collapsed ? 'mdi:chevron-right' : 'mdi:chevron-down' }}</v-icon>
      <v-icon v-if="headingIcon" size="16">{{ headingIcon }}</v-icon>
      <h3 :id="headingId" class="m-0 font-heading text-base text-on-surface">{{ heading }}</h3>
    </button>

    <slot :collapsed="collapsed" :id-base="idBase" :panel-id="panelId"/>
  </section>
</template>
