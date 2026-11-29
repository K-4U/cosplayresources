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
      class="cursor-pointer transition-transform duration-150 hover:translate-x-1"
      variant="flat"
      @click="router.push(`/news/${item.id}`)"
  >
    <v-card-text class="p-6">
      <h2 class="text-[22px] leading-7 font-heading font-bold mb-2">{{ item.title }}</h2>

      <p v-if="excerpt" class="text-sm text-medium-emphasis line-clamp-3 mb-4">{{ excerpt }}</p>

      <div class="flex items-center justify-between flex-wrap gap-3">
        <!-- Author + date -->
        <div class="flex items-center gap-2">
          <UserAvatar :user-id="item.owner ?? undefined" size="24"/>
          <span class="text-sm font-medium">{{ authorName }}</span>
          <span class="text-medium-emphasis text-xs">·</span>
          <span class="text-xs text-medium-emphasis">{{ formatDate(item.createdAt) }}</span>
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
