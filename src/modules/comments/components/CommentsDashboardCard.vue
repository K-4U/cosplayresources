<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import WashiTape from '@/components/ui/WashiTape.vue'
import {Can, useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import {useCommentParents, type CommentParent} from '@/modules/comments/composables/useCommentParents'
import type {Schema} from '@amplify/data/resource'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()
const {loadCommentParents} = useCommentParents()

const items = ref<Schema['Comment']['type'][]>([])
const contextMap = ref<Record<string, CommentParent>>({})
const loading = ref(true)
const permission = {action: 'read', subject: 'Comment'} as const
const permitted = computed(() => can(permission.action, permission.subject))

onMounted(async () => {
  if (!permitted.value) return
  try {
    const res = await client.models.Comment.list()
    const byDate = (a: { createdAt?: string | null }, b: { createdAt?: string | null }) =>
        (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
    // Deleted comments are kept as blank rows: they have nothing to show here.
    const recent = res.data.filter(comment => !comment.deleted).sort(byDate).slice(0, 5)
    items.value = recent
    contextMap.value = await loadCommentParents(recent)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <v-col cols="12" md="6" lg="4">
    <div class="group relative h-full">
    <WashiTape seed="dash-comments"/>
    <v-card class="h-full">
      <v-card-text class="p-6">
        <div class="flex items-center gap-2 mb-4">
          <v-icon color="success">mdi:comment-outline</v-icon>
        <v-card-title class="p-0 text-[22px] leading-7 font-heading font-bold">{{ t('home.dashboard.recent.comments') }}</v-card-title>
        </div>
        <template v-if="loading">
          <v-skeleton-loader v-for="i in 3" :key="`cs-${i}`" class="mb-3" type="list-item-two-line"/>
        </template>
        <template v-else-if="items.length">
          <v-list class="bg-transparent p-0 [&_.v-list-item__prepend]:me-3 [&_.v-list-item__prepend]:flex [&_.v-list-item__prepend]:min-w-7 [&_.v-list-item__prepend]:w-7 [&_.v-list-item__prepend]:justify-center" role="presentation">
            <v-list-item
                v-for="comment in items"
                :key="comment.id"
                :to="contextMap[comment.id]?.to"
                class="px-2 mb-1"
                rounded="lg"
            >
              <template #prepend>
                <v-icon color="success" size="20">mdi:comment</v-icon>
              </template>
              <template #title>
                <span class="text-sm">
                  {{ comment.content ? comment.content.slice(0, 80) + (comment.content.length > 80 ? '…' : '') : '' }}
                </span>
              </template>
              <template v-if="contextMap[comment.id]" #subtitle>
                <span class="text-xs text-medium-emphasis">
                  {{ t('home.dashboard.commentOn') }}
                  <span class="text-primary font-medium">{{ contextMap[comment.id].title }}</span>
                </span>
              </template>
            </v-list-item>
          </v-list>
        </template>
        <p v-else class="text-sm text-medium-emphasis italic">{{ t('home.dashboard.empty.comments') }}</p>
      </v-card-text>
    </v-card>
    </div>
    </v-col>
  </Can>
</template>
