<script lang="ts" setup>
import {ref} from 'vue'
import FeaturedAdminRow from '@/modules/featured/components/FeaturedAdminRow.vue'
import type {FeaturedCosplayRecord} from '@/modules/featured/types'

const props = defineProps<{
  /** DOM id of the heading (labels the section). */
  headingId: string
  title: string
  /** The entries of this section. */
  entries: FeaturedCosplayRecord[]
  /** Every entry of the list (each row derives its position and the 12-photo cap from them). */
  allEntries: FeaturedCosplayRecord[]
  emptyText: string
  /** Orderable section ("On the home page"): move buttons and drag handles. */
  orderable?: boolean
}>()

const emit = defineEmits<{
  toggle: [entry: FeaturedCosplayRecord, active: boolean]
  move: [entry: FeaturedCosplayRecord, direction: 'up' | 'down']
  /** Drag and drop: move the entry with `id` to the 0-based `targetIndex`. */
  reorder: [id: string, targetIndex: number]
  delete: [entry: FeaturedCosplayRecord]
}>()

// Native HTML5 drag and drop (no library). The move buttons are the keyboard and touch path.
const draggingId = ref<string | null>(null)
const overId = ref<string | null>(null)

function onDragStart(entry: FeaturedCosplayRecord, event: DragEvent) {
  draggingId.value = entry.id
  event.dataTransfer?.setData('text/plain', entry.id)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function onDragOver(entry: FeaturedCosplayRecord, event: DragEvent) {
  if (!draggingId.value || draggingId.value === entry.id) return
  event.preventDefault()
  overId.value = entry.id
}

function onDrop(entry: FeaturedCosplayRecord, event: DragEvent) {
  event.preventDefault()
  const dragged = draggingId.value
  onDragEnd()
  if (!dragged || dragged === entry.id) return
  emit('reorder', dragged, props.entries.findIndex(candidate => candidate.id === entry.id))
}

function onDragEnd() {
  draggingId.value = null
  overId.value = null
}
</script>

<template>
  <section :aria-labelledby="headingId" :data-testid="`${headingId}-section`" class="d-flex flex-column ga-3">
    <h2 :id="headingId" class="text-title-large">{{ title }}</h2>
    <!-- Explicit role: `list-style: none` makes Safari/VoiceOver drop the list semantics. -->
    <ul v-if="entries.length" class="featured-section__list d-flex flex-column ga-3" role="list">
      <FeaturedAdminRow
          v-for="entry in entries"
          :key="entry.id"
          :dragging="draggingId === entry.id"
          :drop-target="overId === entry.id"
          :entries="allEntries"
          :entry="entry"
          :orderable="orderable"
          @delete="emit('delete', entry)"
          @dragend="onDragEnd"
          @dragleave="overId = null"
          @dragover="onDragOver(entry, $event)"
          @dragstart="onDragStart(entry, $event)"
          @drop="onDrop(entry, $event)"
          @move="emit('move', entry, $event)"
          @toggle="emit('toggle', entry, $event)"
      />
    </ul>
    <p v-else class="text-body-medium text-medium-emphasis">{{ emptyText }}</p>
  </section>
</template>

<style scoped>
.featured-section__list {
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
