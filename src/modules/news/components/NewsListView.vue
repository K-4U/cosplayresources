<script lang="ts" setup>
import type {Schema} from '../../../../amplify/data/resource'
import {useRouter} from 'vue-router'

const props = defineProps<{
  items: Schema['NewsItem']['type'][]
}>()

const router = useRouter()

function getExcerpt(item: Schema['NewsItem']['type']) {
  const source = item.summary?.trim() || item.content?.trim() || ''
  if (source.length <= 150) return source
  return `${source.slice(0, 150).trimEnd()}…`
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <v-card
        v-for="item in props.items"
        :key="item.id"
        class="glass-card news-list-item"
        elevation="0"
        variant="flat"
        @click="router.push(`/news/${item.id}`)"
    >
      <div class="pa-5 pa-md-6 d-flex flex-column ga-4">
        <div class="d-flex align-start justify-space-between ga-3 flex-wrap">
          <div class="min-w-0">
            <div class="text-h6 font-weight-bold mb-2 text-break">{{ item.title }}</div>
            <div class="d-flex align-center ga-2 text-caption text-medium-emphasis flex-wrap">
              <v-icon color="primary" size="16">mdi:calendar-outline</v-icon>
              <span>{{ formatDate(item.createdAt) }}</span>
            </div>
          </div>
          <v-chip
              :color="item.published ? 'success' : 'warning'"
              size="small"
              variant="tonal"
          >
            {{ item.published ? $t('news.published') : $t('news.draft') }}
          </v-chip>
        </div>

        <p class="text-body-2 text-medium-emphasis ma-0 news-excerpt">
          {{ getExcerpt(item) }}
        </p>

        <div class="d-flex align-center text-primary font-weight-medium text-body-2 ga-2">
          <v-icon size="18">mdi:arrow-right</v-icon>
          <span>{{ $t('news.readMore') }}</span>
        </div>
      </div>
    </v-card>
  </div>
</template>

<style scoped>
.news-list-item {
  cursor: pointer;
  transition: transform 0.15s ease;
}

.news-list-item:hover {
  transform: translateX(4px);
}

.news-excerpt {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
