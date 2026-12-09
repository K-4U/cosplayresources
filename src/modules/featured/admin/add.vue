<script lang="ts" setup>
definePage({meta: {titleKey: 'pageTitles.admin.featured.add', action: 'admin', subject: 'Featured'}})
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {usePageActions} from '@/composables/usePageActions'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import FeaturedForm from '@/modules/featured/components/FeaturedForm.vue'

const {t} = useI18n()
const router = useRouter()

usePageActions(() => [
  {id: 'list.back', labelKey: 'featured.admin.actions.backToList', icon: 'mdi:arrow-left', run: () => router.push('/admin/featured')},
])

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.featured.breadcrumb'), to: '/admin/featured'},
  {title: t('featured.admin.add.title'), disabled: true},
]

// The entry now exists and its photo is processing: continue on the edit page, which follows the status
// live and lets the admin switch the photo on once it is ready.
function onSaved({id}: { id: string }) {
  void router.replace(`/admin/featured/${id}`)
}
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <v-row justify="center">
      <v-col cols="12" lg="8" md="10">
        <v-card class="">
          <v-card-title class="p-6 pb-2">
            <h1 class="text-[28px] leading-9 font-heading">{{ t('featured.admin.add.title') }}</h1>
          </v-card-title>
          <v-card-text class="p-6 pt-4">
            <FeaturedForm @saved="onSaved"/>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
