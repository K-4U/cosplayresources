<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import {PUBLISHED_FILTER} from '@/drafts/published'
import ProfileItemsSection from '@/modules/users/components/profile/ProfileItemsSection.vue'

const props = defineProps<{ userId: string }>()

const {t} = useI18n()
const client = useData()

async function load() {
  const {data} = await client.models.Store.list({filter: {and: [PUBLISHED_FILTER, {owner: {contains: props.userId}}]}})
  return data.map(store => ({
    id: store.id,
    to: `/stores/${store.id}`,
    title: store.name ?? '',
    subtitle: store.description ?? undefined,
    faviconUrl: store.faviconUrl,
    fallbackIcon: 'mdi:store-outline',
  }))
}
</script>

<template>
  <ProfileItemsSection :empty-text="t('publicProfile.empty.storesText')" :load="load" subject="Store"/>
</template>
