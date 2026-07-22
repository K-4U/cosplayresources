<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {Can, useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'
import type {Schema} from '@amplify/data/resource'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()

const items = ref<Schema['NewsItem']['type'][]>([])
const loading = ref(true)
const permission = {action: 'read', subject: 'News'} as const
const permitted = computed(() => can(permission.action, permission.subject))

function truncateContent(content: string | null | undefined, maxChars = 800): string {
  if (!content) return ''
  if (content.length <= maxChars) return content
  const cut = content.lastIndexOf(' ', maxChars)
  return content.slice(0, cut > 0 ? cut : maxChars) + '…'
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {day: '2-digit', month: 'short', year: 'numeric'}).format(new Date(value))
}

onMounted(async () => {
  if (!permitted.value) return
  try {
    const res = await client.models.NewsItem.list({filter: {published: {eq: true}}})
    const byDate = (a: { createdAt?: string | null }, b: { createdAt?: string | null }) =>
        (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
    items.value = [...res.data].sort(byDate).slice(0, 3)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <v-col cols="12">
    <v-card class="tactile-card mb-4" elevation="0">
      <v-card-text class="pa-6">
        <template v-if="loading">
          <v-skeleton-loader v-for="i in 2" :key="`ns-${i}`" class="mb-3" type="article"/>
        </template>
        <template v-else>
          <div class="d-flex align-center ga-2 mb-4">
            <v-icon color="warning">mdi:newspaper-variant-outline</v-icon>
            <v-card-title class="pa-0 text-title-large font-weight-bold">{{ t('home.dashboard.recentNews') }}</v-card-title>
            <v-spacer/>
            <v-btn append-icon="mdi:arrow-right" color="warning" to="/news" variant="text">
              {{ t('home.readNews') }}
            </v-btn>
          </div>

          <p v-if="!items.length" class="text-body-medium text-medium-emphasis font-italic">
            {{ t('home.dashboard.noNews') }}
          </p>

          <template v-for="(item, index) in items" :key="item.id">
            <v-divider v-if="index > 0" class="my-6"/>
            <h2 class="text-headline-small font-weight-bold mb-1 text-break">{{ item.title }}</h2>
            <div class="d-flex align-center ga-1 text-body-small text-medium-emphasis mb-3">
              <v-icon size="13">mdi:calendar-outline</v-icon>
              <span>{{ formatDate(item.createdAt) }}</span>
            </div>
            <MarkdownRenderer
                v-if="item.content"
                :content="truncateContent(item.content)"
                class="text-body-medium news-preview-md mb-3"
            />
            <p v-else-if="item.summary" class="text-body-medium text-medium-emphasis mb-3">{{ item.summary }}</p>
            <v-btn :to="`/news/${item.id}`" append-icon="mdi:arrow-right" color="warning" variant="text">
              {{ t('home.dashboard.readMore') }}
            </v-btn>
          </template>
        </template>
      </v-card-text>
    </v-card>
    </v-col>
  </Can>
</template>

<style scoped>
.news-preview-md :deep(h1),
.news-preview-md :deep(h2),
.news-preview-md :deep(h3) {
  font-size: 1rem;
  font-weight: 600;
  margin-bottom: 0.25rem;
}

.news-preview-md :deep(p) {
  margin-bottom: 0.5rem;
}

.news-preview-md :deep(ul),
.news-preview-md :deep(ol) {
  padding-left: 1.25rem;
  margin-bottom: 0.5rem;
}
</style>
