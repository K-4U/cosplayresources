<script lang="ts" setup>
import {onMounted, ref} from 'vue'
import {Can, useAbility} from '@casl/vue'
import type {AppAbility, Subject} from '@/plugins/ability'
import RelatedItemsCard, {type RelatedItem} from '@/components/ui/RelatedItemsCard.vue'

const props = defineProps<{
  /** What the visitor needs `read` on to see this section. */
  subject: Subject
  emptyText: string
  /** Loads the member's items; only called when the visitor may read them. */
  load: () => Promise<RelatedItem[]>
}>()

const emit = defineEmits<{ count: [count: number] }>()

const {can} = useAbility<AppAbility>()
const items = ref<RelatedItem[]>([])
const loading = ref(true)

onMounted(async () => {
  if (!can('read', props.subject)) return
  try {
    items.value = await props.load()
    emit('count', items.value.length)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <Can :a="subject" I="read">
    <RelatedItemsCard :empty-text="emptyText" :items="items" :loading="loading"/>
  </Can>
</template>
