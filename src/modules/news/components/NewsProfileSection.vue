<script lang="ts" setup>
import {newsPath} from '@/utils/slugRoute'
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import ProfileItemsSection from '@/modules/users/components/profile/ProfileItemsSection.vue'

const props = defineProps<{ userId: string }>()

const {t} = useI18n()
const client = useData()

async function load() {
  const {data} = await client.models.NewsItem.list({
    filter: {owner: {contains: props.userId}, published: {eq: true}}
  })
  return data.map(item => ({
    id: item.id,
    to: newsPath(item),
    title: item.title,
    subtitle: item.summary ?? undefined,
    fallbackIcon: 'mdi:newspaper-variant',
  }))
}
</script>

<template>
  <ProfileItemsSection :empty-text="t('publicProfile.empty.newsText')" :load="load" subject="News"/>
</template>
