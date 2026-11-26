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
    <v-card class="mb-4">
      <v-card-text class="p-6">
        <template v-if="loading">
          <v-skeleton-loader v-for="i in 2" :key="`ns-${i}`" class="mb-3" type="article"/>
        </template>
        <template v-else>
          <div class="flex items-center gap-2 mb-4">
            <v-icon color="warning">mdi:newspaper-variant-outline</v-icon>
            <v-card-title class="p-0 text-[22px] leading-7 font-heading font-bold">{{ t('home.dashboard.recentNews') }}</v-card-title>
            <v-spacer/>
            <v-btn append-icon="mdi:arrow-right" color="warning" to="/news" variant="text">
              {{ t('home.readNews') }}
            </v-btn>
          </div>

          <p v-if="!items.length" class="text-sm text-medium-emphasis italic">
            {{ t('home.dashboard.noNews') }}
          </p>

          <template v-for="(item, index) in items" :key="item.id">
            <v-divider v-if="index > 0" class="my-6"/>
            <h2 class="text-2xl font-heading font-bold mb-1 break-words">{{ item.title }}</h2>
            <div class="flex items-center gap-1 text-xs text-medium-emphasis mb-3">
              <v-icon size="13">mdi:calendar-outline</v-icon>
              <span>{{ formatDate(item.createdAt) }}</span>
            </div>
            <MarkdownRenderer
                v-if="item.content"
                :content="truncateContent(item.content)"
                class="text-sm mb-3 [&_:is(h1,h2,h3)]:mb-1! [&_:is(h1,h2,h3)]:text-base! [&_:is(h1,h2,h3)]:font-semibold! [&_p]:mb-2! [&_:is(ul,ol)]:mb-2! [&_:is(ul,ol)]:pl-5!"
            />
            <p v-else-if="item.summary" class="text-sm text-medium-emphasis mb-3">{{ item.summary }}</p>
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
