<script setup lang="ts">
definePage({meta: {titleKey: 'pageTitles.comment'}})

import {onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useData} from '@/composables/useData'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import NotFoundPage from '@/components/ui/NotFoundPage.vue'
import {commentPath} from '../commentFeedbackOptions'

/**
 * `/comments/<id>`: a comment has no page of its own, it sits on a store, tip or news item. Notifications about a report and the
 * moderators' queue only know the comment's id, so this finds the page and goes there, scrolled to the comment. A removed
 * comment keeps its page ids (only its text and author go), so it opens the page too.
 */
const route = useRoute()
const router = useRouter()
const client = useData()
const notFound = ref(false)

onMounted(async () => {
  const id = String((route.params as {id?: string}).id ?? '')
  const {data} = await client.models.Comment.get({id}, {selectionSet: ['id', 'storeId', 'tipId', 'newsItemId']} as any)
  const path = data ? commentPath(data as {id: string}) : undefined
  if (path) await router.replace(path)
  else notFound.value = true
})
</script>

<template>
  <NotFoundPage v-if="notFound"/>
  <CenteredSpinner v-else/>
</template>
