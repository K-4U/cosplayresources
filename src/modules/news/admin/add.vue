<script lang="ts" setup>
definePage({meta: {action: 'admin', subject: 'News'}})
import {ref} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {useAuditLog} from '@/composables/useAuditLog'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import NewsForm from '@/modules/news/components/NewsForm.vue'
import type {NewsFormValues} from '@/modules/news/composables/useNewsForm'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const client = useData()
const audit = useAuditLog()
const toast = useToastStore()
const router = useRouter()
const {user} = useAuth()

const saving = ref(false)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.news.breadcrumb'), to: '/admin/news'},
  {title: t('news.addBreadcrumb'), disabled: true},
]

async function saveNews(payload: NewsFormValues) {
  saving.value = true
  try {
    const {data} = await client.models.NewsItem.create({
      title: payload.title,
      summary: payload.summary || undefined,
      content: payload.content,
      published: payload.published,
      owner: user.value?.userId,
    }, {authMode: 'userPool'})

    if (data) {
      await audit.log({
        entityType: 'NewsItem',
        entityId: data.id,
        entityLabel: data.title,
        action: 'create',
        newValue: JSON.stringify({title: data.title, published: data.published}),
      })
    }

    toast.success(t('news.saveSuccess'))
    router.push('/admin/news')
  } catch (error: any) {
    captureHandledError(error, { context: 'NewsAdminAdd.create' })
    console.error(error)
    toast.error(`${t('news.saveFailed')}: ${error.message || ''}`)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <v-row justify="center">
      <v-col cols="12" lg="8" md="10">
        <v-card class="">
          <v-card-title class="text-[28px] leading-9 font-heading p-6 pb-2">{{ t('news.addTitle') }}</v-card-title>
          <v-card-text class="p-6 pt-4">
            <NewsForm
                :loading="saving"
                @cancel="router.push('/admin/news')"
                @submit="saveNews"
            />
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
