<script lang="ts" setup>
import {storePath} from '@/utils/slugRoute'
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import {isClosedStore} from '@/modules/stores/utils/storeClosed'
import {PUBLISHED_FILTER} from '@/drafts/published'
import ProfileItemsSection from '@/modules/users/components/profile/ProfileItemsSection.vue'

const props = defineProps<{ userId: string }>()

const {t} = useI18n()
const client = useData()

async function load() {
  const {data} = await client.models.Store.list({filter: {and: [PUBLISHED_FILTER, {owner: {contains: props.userId}}]}})
  // A profile is for discovering stores: closed ones stay out (the owner finds them in "My stores").
  return data.filter(store => !isClosedStore(store)).map(store => ({
    id: store.id,
    to: storePath(store),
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
