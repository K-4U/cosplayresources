<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {newsPath} from '@/utils/slugRoute'

const props = defineProps<{
  item: Schema['NewsItem']['type']
  /** Undefined while the counts are loading or when they failed to load. */
  commentCount?: number
}>()

const {t} = useI18n()

const label = computed(() => props.commentCount === undefined
  ? t('news.comments.all')
  : t('news.comments.count', props.commentCount))
</script>

<template>
  <v-btn :aria-label="`${label}: ${item.title}`" :to="newsPath(item)" prepend-icon="mdi:comment-outline" size="small">
    {{ label }}
  </v-btn>
</template>
