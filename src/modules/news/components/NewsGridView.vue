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
  <v-row>
    <v-col
        v-for="item in props.items"
        :key="item.id"
        cols="12"
        md="4"
    >
      <v-card
          class="glass-card h-100 news-grid-card"
          elevation="0"
          variant="flat"
          @click="router.push(`/news/${item.id}`)"
      >
        <div class="pa-6 d-flex flex-column h-100 ga-4">
          <div class="d-flex align-start justify-space-between ga-3 flex-wrap">
            <div class="min-w-0">
              <div class="text-overline text-primary d-flex align-center ga-2 mb-2">
                <v-icon size="16">mdi:newspaper-variant-outline</v-icon>
                <span>{{ formatDate(item.createdAt) }}</span>
              </div>
              <div class="text-h6 font-weight-bold text-break">{{ item.title }}</div>
            </div>
            <v-chip
                :color="item.published ? 'success' : 'warning'"
                size="small"
                variant="tonal"
            >
              {{ item.published ? $t('news.published') : $t('news.draft') }}
            </v-chip>
          </div>

          <p class="text-body-2 text-medium-emphasis ma-0 flex-grow-1 news-excerpt">
            {{ getExcerpt(item) }}
          </p>

          <div class="d-flex align-center text-primary font-weight-medium text-body-2 ga-2">
            <span>{{ $t('news.readMore') }}</span>
            <v-icon size="18">mdi:arrow-right</v-icon>
          </div>
        </div>
      </v-card>
    </v-col>
  </v-row>
</template>

<style scoped>
.news-grid-card {
  cursor: pointer;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.news-grid-card:hover {
  transform: translateY(-4px);
}

.news-excerpt {
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
