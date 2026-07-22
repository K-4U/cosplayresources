<script lang="ts" setup>
import {computed} from 'vue'
import {useRouter} from 'vue-router'
import type {Schema} from '@amplify/data/resource'
import {useProfileCache} from '@/composables/useProfileCache'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'

const props = defineProps<{
  item: Schema['NewsItem']['type']
  commentCount: number
}>()

const router = useRouter()
const {profile: authorProfile} = useProfileCache(() => props.item.owner ?? null)

const authorName = computed(() =>
    authorProfile.value?.nickname || authorProfile.value?.username || '…'
)

const excerpt = computed(() => {
  const source = props.item.summary?.trim() || props.item.content?.trim() || ''
  if (source.length <= 200) return source
  return `${source.slice(0, 200).trimEnd()}…`
})

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
  }).format(new Date(value))
}
</script>

<template>
  <v-card
      class="tactile-card news-list-item"
      elevation="0"
      variant="flat"
      @click="router.push(`/news/${item.id}`)"
  >
    <v-card-text class="pa-6">
      <h2 class="text-title-large font-weight-bold mb-2">{{ item.title }}</h2>

      <p v-if="excerpt" class="text-body-medium text-medium-emphasis news-excerpt mb-4">{{ excerpt }}</p>

      <div class="d-flex align-center justify-space-between flex-wrap ga-3">
        <!-- Author + date -->
        <div class="d-flex align-center ga-2">
          <UserAvatar :user-id="item.owner ?? undefined" size="24"/>
          <span class="text-body-medium font-weight-medium">{{ authorName }}</span>
          <span class="text-medium-emphasis text-body-small">·</span>
          <span class="text-body-small text-medium-emphasis">{{ formatDate(item.createdAt) }}</span>
        </div>

        <!-- Comment count -->
        <v-chip density="comfortable" size="small" variant="tonal">
          <template #prepend>
            <v-icon size="13" style="margin-inline-end: 4px">mdi:comment-outline</v-icon>
          </template>
          {{ commentCount }}
        </v-chip>
      </div>
    </v-card-text>
  </v-card>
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
