<script lang="ts" setup>
definePage({meta: {titleKey: 'pageTitles.admin.news.add', action: 'admin', subject: 'News'}})
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import DraftLeaveDialog from '@/drafts/components/DraftLeaveDialog.vue'
import {useDraftAddressSync} from '@/drafts/useDraftActions'
import {useDraftPageActions} from '@/drafts/useDraftPageActions'
import NewsForm from '@/modules/news/components/NewsForm.vue'
import {useNewsForm} from '@/modules/news/composables/useNewsForm'

const {t} = useI18n()
const router = useRouter()

const {session, title, summary, content, validationError, open, publish, saveDraft, unpublish, discardChanges, handleImageUpload} = useNewsForm()

// A new item starts as an empty draft; it is only written to the backend once there is something to keep.
void open(null)

// A refresh after the first autosave lands on the edit page (which opens the draft), not on a blank add page.
useDraftAddressSync(session, '/admin/news/add', (id, slug) => `/admin/news/${slug || id}`)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.news.breadcrumb'), to: '/admin/news'},
  {title: t('news.add.breadcrumb'), disabled: true},
]

const toList = () => router.push('/admin/news')

const {requestPublish, canPublish, publishing} = useDraftPageActions({session, saveDraft: () => saveDraft(), publish: () => publish(toList), unpublish, discard: discardChanges, back: toList})
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <v-row justify="center">
      <v-col cols="12" lg="8" md="10">
        <v-card class="">
          <v-card-title class="text-[28px] leading-9 font-heading p-6 pb-2">{{ t('news.add.title') }}</v-card-title>
          <v-card-text class="p-6 pt-4">
            <NewsForm
                v-model:content="content"
                v-model:summary="summary"
                v-model:title="title"
                :loading="publishing"
                :can-publish="canPublish"
                :on-image-upload="handleImageUpload"
                :session="session"
                :validation-error="validationError"
                @cancel="toList"
                @discard="discardChanges"
                @publish="requestPublish"
                @save-draft="saveDraft"
                @unpublish="unpublish"
            />
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <DraftLeaveDialog :session="session"/>
  </v-container>
</template>
