<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import ProfileItemsSection from '@/modules/users/components/profile/ProfileItemsSection.vue'

const props = defineProps<{ userId: string }>()

const {t} = useI18n()
const client = useData()

async function load() {
  const {data} = await client.models.Tip.list({
    filter: {owner: {contains: props.userId}, published: {eq: true}}
  })
  return data.map(tip => ({
    id: tip.id,
    to: `/tips/${tip.id}`,
    title: tip.title ?? '',
    subtitle: tip.content ?? undefined,
    fallbackIcon: 'mdi:lightbulb-outline',
  }))
}
</script>

<template>
  <ProfileItemsSection :empty-text="t('publicProfile.empty.tipsText')" :load="load" subject="Tip"/>
</template>
