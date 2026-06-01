<script lang="ts" setup>
definePage({meta: {requiresAuth: true}})
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import type {Schema} from '../../../../amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/auth/composables/useAuth'
import {useToastStore} from '@/stores/toast'

type TipRecord = Schema['Tip']['type']
type FilterMode = 'all' | 'published' | 'drafts'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const router = useRouter()
const {user, checkStatus} = useAuth()

const loading = ref(true)
const filter = ref<FilterMode>('all')
const tips = ref<TipRecord[]>([])
const deletingId = ref<string | null>(null)
const togglingId = ref<string | null>(null)

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: t('tips.myTips'), disabled: true},
])

const filteredTips = computed(() => {
  if (filter.value === 'published') {
    return tips.value.filter(tip => !!tip.published)
  }

  if (filter.value === 'drafts') {
    return tips.value.filter(tip => !tip.published)
  }

  return tips.value
})

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

async function loadTips() {
  loading.value = true

  try {
    const ownedTips: TipRecord[] = []
    let nextToken: string | null | undefined

    do {
      const response = await ((client.models.Tip as any).list(nextToken ? {nextToken} : {}, {authMode: 'userPool'}) as Promise<{
        data?: TipRecord[];
        nextToken?: string | null
      }>)
      ownedTips.push(...(response.data ?? []))
      nextToken = response.nextToken
    } while (nextToken)

    const currentUserId = user.value?.userId
    tips.value = ownedTips
        .filter(tip => tip.owner === currentUserId)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
  } finally {
    loading.value = false
  }
}

async function deleteTip(tip: TipRecord) {
  deletingId.value = tip.id

  try {
    const {remove} = await import('aws-amplify/storage')
    const imageKeys = (tip.imageKeys ?? []).filter((key): key is string => Boolean(key))
    await Promise.all(imageKeys.map(key => remove({path: key})))
    await (client.models.Tip as any).delete({id: tip.id}, {authMode: 'userPool'})
    tips.value = tips.value.filter(current => current.id !== tip.id)
    toast.success(t('tips.deleteSuccess'))
  } catch (error) {
    console.error('Failed to delete tip:', error)
    toast.error(t('tips.deleteFailed'))
  } finally {
    deletingId.value = null
  }
}

async function togglePublished(tip: TipRecord, nextValue: boolean) {
  togglingId.value = tip.id

  try {
    await (client.models.Tip as any).update({
      id: tip.id,
      published: nextValue,
    }, {authMode: 'userPool'})

    const match = tips.value.find(current => current.id === tip.id)
    if (match) {
      match.published = nextValue
    }
  } catch (error) {
    console.error('Failed to update tip:', error)
    toast.error(t('tips.shareFailed'))
  } finally {
    togglingId.value = null
  }
}

onMounted(async () => {
  await checkStatus({background: true})
  if (!user.value) {
    await router.replace('/tips')
    return
  }

  await loadTips()
})
</script>

<template>
  <v-container class="py-8">
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="d-flex align-center justify-space-between flex-wrap ga-4 mb-6">
      <div>
        <h1 class="text-h4 font-weight-bold mb-2">{{ t('tips.myTips') }}</h1>
      </div>

      <v-chip-group v-model="filter" mandatory>
        <v-chip value="all" variant="outlined">{{ t('tips.filterAll') }}</v-chip>
        <v-chip value="published" variant="outlined">{{ t('tips.filterPublished') }}</v-chip>
        <v-chip value="drafts" variant="outlined">{{ t('tips.filterDrafts') }}</v-chip>
      </v-chip-group>
    </div>

    <div v-if="loading" class="d-flex justify-center py-12">
      <v-progress-circular color="primary" indeterminate size="48"/>
    </div>

    <v-row v-else-if="filteredTips.length">
      <v-col v-for="tip in filteredTips" :key="tip.id" cols="12">
        <v-card class="glass-card" elevation="0">
          <v-card-text class="d-flex flex-column flex-md-row justify-space-between ga-4">
            <div class="flex-grow-1">
              <div class="d-flex align-center flex-wrap ga-2 mb-2">
                <h2 class="text-h6 font-weight-bold mb-0">{{ tip.title || t('tips.untitled') }}</h2>
                <v-chip :color="tip.published ? 'success' : 'warning'" size="small" variant="tonal">
                  {{ tip.published ? t('tips.published') : t('tips.draftChip') }}
                </v-chip>
              </div>

              <div class="d-flex align-center flex-wrap ga-3 text-caption text-medium-emphasis mb-3">
                <div class="d-flex align-center ga-1">
                  <v-icon size="14">mdi:calendar-outline</v-icon>
                  <span>{{ formatDate(tip.createdAt) }}</span>
                </div>
                <div class="d-flex align-center ga-1">
                  <v-rating
                      :model-value="tip.skillLevel ?? 0"
                      color="warning"
                      density="compact"
                      empty-icon="mdi:star-outline"
                      full-icon="mdi:star"
                      readonly
                      size="14"
                  />
                </div>
              </div>
            </div>

            <div class="d-flex flex-column align-md-end ga-3">
              <v-switch
                  :disabled="togglingId === tip.id"
                  :loading="togglingId === tip.id"
                  :model-value="!!tip.published"
                  color="primary"
                  hide-details
                  inset
                  @update:model-value="togglePublished(tip, Boolean($event))"
              >
                <template #label>
                  <span class="text-body-2">{{ t('tips.published') }}</span>
                </template>
              </v-switch>

              <div class="d-flex flex-wrap justify-md-end ga-2">
                <v-btn :to="`/tips/${tip.id}/edit`" variant="outlined">
                  {{ t('common.edit') }}
                </v-btn>
                <ConfirmDialog :loading="deletingId === tip.id" :message="t('tips.deleteConfirm')"
                               @confirm="deleteTip(tip)">
                  <template #activator="{props}">
                    <v-btn :loading="deletingId === tip.id" color="error" v-bind="props"
                           variant="text">
                      {{ t('common.delete') }}
                    </v-btn>
                  </template>
                </ConfirmDialog>
              </div>
            </div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-empty-state
        v-else
        :text="t('tips.noMyTips')"
        :title="t('tips.myTips')"
        icon="mdi:lightbulb-on-outline"
    >
      <template #actions>
        <v-btn color="primary" to="/tips/add">
          {{ t('tips.shareTitle') }}
        </v-btn>
      </template>
    </v-empty-state>

    <v-btn class="my-tips-fab" color="primary" icon to="/tips/add">
      <v-icon>mdi:plus</v-icon>
    </v-btn>
  </v-container>
</template>

<style scoped>
.my-tips-fab {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 10;
}
</style>
