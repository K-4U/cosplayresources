<script lang="ts" setup>
definePage({
  meta: {
    titleKey: 'admin.tipTags.title',
    action: 'admin',
    subject: 'Tip',
    adminCard: {icon: 'mdi:tag-multiple-outline', title: 'Tip Tags', description: 'Manage tags and categories used to categorise tips'}
  }
})
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import TagTreeEditor from '@/components/admin/TagTreeEditor.vue'

const {t} = useI18n()

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.tipTags.breadcrumb'), disabled: true}
]
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-[28px] leading-9 font-heading mb-6">{{ t('admin.tipTags.title') }}</h1>

    <TagTreeEditor category-model-name="TipTagCategory" tag-model-name="TipTag"/>
  </v-container>
</template>
