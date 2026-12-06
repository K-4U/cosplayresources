<script lang="ts" setup>
definePage({
  meta: {
    titleKey: 'admin.storeTags.title',
    action: 'admin',
    subject: 'Store',
    adminCard: {icon: 'mdi:tag-multiple-outline', title: 'Store Tags', description: 'Manage tags and categories used to categorise stores'}
  }
})
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import TagTreeEditor from '@/components/admin/TagTreeEditor.vue'

const {t} = useI18n()

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.storeTags.breadcrumb'), disabled: true}
]
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-[28px] leading-9 font-heading mb-6">{{ t('admin.storeTags.title') }}</h1>

    <TagTreeEditor category-model-name="StoreTagCategory" tag-model-name="StoreTag"/>
  </v-container>
</template>
