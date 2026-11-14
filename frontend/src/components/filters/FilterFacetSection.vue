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
  <section :aria-labelledby="headingId" class="filter-drawer__group">
    <button
        :aria-expanded="!collapsed"
        :aria-controls="panelId"
        class="filter-drawer__group-toggle"
        type="button"
        @click="emit('toggle')"
    >
      <v-icon size="18">{{ collapsed ? 'mdi:chevron-right' : 'mdi:chevron-down' }}</v-icon>
      <v-icon v-if="headingIcon" size="16">{{ headingIcon }}</v-icon>
      <h3 :id="headingId">{{ heading }}</h3>
    </button>

    <slot :collapsed="collapsed" :id-base="idBase" :panel-id="panelId"/>
  </section>
</template>
