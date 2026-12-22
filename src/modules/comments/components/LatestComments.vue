<script lang="ts" setup>
import {ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import HomeCardGrid from '@/components/home/HomeCardGrid.vue'
import HomeSection from '@/components/home/HomeSection.vue'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import WashiTape from '@/components/ui/WashiTape.vue'
import {useData} from '@/composables/useData'
import {useLatestItems} from '@/composables/useLatestItems'
import {useCommentParents, type CommentParent} from '@/modules/comments/composables/useCommentParents'
import {excerptOf} from '@/modules/comments/excerpt'

const COUNT = 3
const EXCERPT_LENGTH = 160

const {t} = useI18n()
const client = useData()
const {loadCommentParents} = useCommentParents()
const {items, loading} = useLatestItems<Schema['Comment']['type']>({
  subject: 'Comment',
  fetchPage: nextToken => client.models.Comment.list({nextToken}),
  count: COUNT,
  // Deleted comments are kept as blank rows: they have nothing to show here.
  keep: comment => !comment.deleted,
})

const parents = ref<Record<string, CommentParent>>({})
watch(items, async comments => {
  parents.value = await loadCommentParents(comments)
})
</script>

<template>
  <HomeSection v-if="loading || items.length" :title="t('home.latest.comments.title')">
    <HomeCardGrid v-slot="{item}" :count="COUNT" :items="items" :loading="loading">
      <div class="group relative h-full transition-transform duration-200 hover:-translate-y-1 motion-reduce:transform-none">
        <WashiTape :seed="item.id"/>
        <v-card
            :to="parents[item.id]?.to"
            class="flex h-full flex-col gap-3 p-4 transition-shadow duration-200 group-hover:shadow-paper-lifted"
            variant="flat"
        >
          <p class="m-0 line-clamp-3 grow break-words">{{ excerptOf(item.content, EXCERPT_LENGTH) }}</p>
          <p class="m-0 text-sm text-medium-emphasis">
            <template v-if="parents[item.id]">
              {{ t('home.latest.comments.on') }} <span class="font-semibold text-primary">{{ parents[item.id].title }}</span> ·
            </template>
            <RelativeDate :date="item.createdAt"/>
          </p>
        </v-card>
      </div>
    </HomeCardGrid>
  </HomeSection>
</template>
