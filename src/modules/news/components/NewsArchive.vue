<script lang="ts" setup>
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import WashiTape from '@/components/ui/WashiTape.vue'
import NewsRow from '@/modules/news/components/NewsRow.vue'
import {formatMonthYear} from '@/utils/dateFormat'

type NewsItem = Schema['NewsItem']['type']

/** Older news, newest first, in one card per month. */
const props = defineProps<{
  items: NewsItem[]
  commentCounts?: Record<string, number>
  newIds: ReadonlySet<string>
}>()

const emit = defineEmits<{
  open: [id: string]
}>()

const months = computed(() => {
  const groups = new Map<string, NewsItem[]>()
  for (const item of props.items) {
    const month = formatMonthYear(item.createdAt)
    groups.set(month, [...(groups.get(month) ?? []), item])
  }
  return [...groups].map(([label, items]) => ({label, items}))
})
</script>

<template>
  <div class="flex flex-col gap-8">
    <section v-for="month in months" :key="month.label" :aria-label="month.label">
      <h2 class="mt-0 mb-6 text-xl font-heading font-bold first-letter:uppercase">{{ month.label }}</h2>
      <div class="relative">
        <WashiTape :seed="`news-${month.items[0].id}`"/>
        <v-card variant="flat">
          <!-- Own wrapper: v-card adds elements of its own, which would get a divider too. -->
          <div class="divide-y divide-line">
            <NewsRow
                v-for="item in month.items"
                :key="item.id"
                :comment-count="commentCounts && (commentCounts[item.id] ?? 0)"
                :is-new="newIds.has(item.id)"
                :item="item"
                @open="emit('open', item.id)"
            />
          </div>
        </v-card>
      </div>
    </section>
  </div>
</template>
