<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import type {Schema} from '../../../amplify/data/resource'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useToastStore} from '../../stores/toast'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import CenteredSpinner from '../../components/feedback/CenteredSpinner.vue'
import ConfirmDialog from '../../components/ui/ConfirmDialog.vue'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const { user, isAdmin } = useAuth()
const tipId = (route.params as any).id as string

const tip = ref<Schema['Tip']['type'] | null>(null)
const tipOwnerProfile = ref<Schema['Profile']['type'] | null>(null)
const loading = ref(true)

const breadcrumbs = ref([
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: '...', disabled: true}
])

async function fetchTip() {
  loading.value = true
  try {
    const res = await client.models.Tip.get({ id: tipId })
    tip.value = res.data

    if (res.data?.title) {
      breadcrumbs.value[2].title = res.data.title
    }

    if (res.data?.owner) {
      const {data: p} = await client.models.Profile.get({userId: res.data.owner})
      if (p) tipOwnerProfile.value = p
    }
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
}

async function deleteTip() {
  try {
    await client.models.Tip.delete({ id: tipId }, { authMode: 'userPool' })
    toast.success(t('tips.deleteSuccess'))
    router.push('/tips')
  } catch (err: any) {
    console.error(err)
    toast.error(t('tips.deleteFailed') + ': ' + (err.message || ''))
  }
}

const isOwner = (ownerId?: string | null) => user.value && ownerId === user.value.userId
const canEdit = (ownerId?: string | null) => isAdmin.value || isOwner(ownerId)

onMounted(fetchTip)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <CenteredSpinner v-if="loading" :size="64"/>

    <v-row v-else-if="tip" justify="center">
      <v-col cols="12" md="10">
        <v-card class="glass-card pa-12" elevation="0">
          <v-card-title class="text-h2 font-weight-black mb-6 px-0">{{ tip.title }}</v-card-title>
          <v-card-subtitle class="mb-8 px-0 d-flex align-center flex-wrap gap-4">
            <div class="d-flex align-center">
              <v-icon class="mr-2" size="small">mdi:calendar</v-icon>
              {{ t('common.postedOn') }} {{ new Date(tip.createdAt).toLocaleDateString('en-GB') }}
            </div>
            <div v-if="tipOwnerProfile" class="d-flex align-center">
              <v-icon class="mr-2" size="small">mdi:account</v-icon>
              {{ t('common.addedBy') }} <span class="text-primary font-weight-bold ml-1">{{
                tipOwnerProfile.nickname
              }}</span>
            </div>
          </v-card-subtitle>
          <v-card-text class="text-body-1 px-0 text-medium-emphasis"
                       style="line-height: 2; font-size: 1.1rem !important; white-space: pre-wrap;">
            {{ tip.content }}
          </v-card-text>
          <v-divider class="my-10 opacity-25"></v-divider>
          <v-card-actions class="px-0">
            <v-btn class="text-none px-6" color="primary" prepend-icon="mdi:arrow-left" rounded="xl" to="/tips"
                   variant="tonal">
              {{ t('tips.backToTips') }}
            </v-btn>
            <v-spacer></v-spacer>
            <template v-if="canEdit(tip.owner)">
              <ConfirmDialog :message="t('tips.deleteConfirm')" @confirm="deleteTip">
                <template #activator="{props: dp}">
                  <v-btn class="text-none px-6" color="error" prepend-icon="mdi:delete" rounded="xl" v-bind="dp"
                         variant="text">
                    {{ t('common.delete') }}
                  </v-btn>
                </template>
              </ConfirmDialog>
            </template>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>

    <v-alert v-else type="error" variant="tonal">{{ t('tips.notFound') }}</v-alert>
  </v-container>
</template>
