<script lang="ts" setup>
definePage({meta: {action: 'read', subject: 'Tip'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import NotFoundPage from '@/components/ui/NotFoundPage.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'
import {useBackNavigation} from '@/composables/useBackNavigation'
import {useData} from '@/composables/useData'
import {useProfileCache} from '@/composables/useProfileCache'
import {useAuth} from '@/modules/users/composables/useAuth'
import CommentSection from '@/modules/comments/components/CommentSection.vue'
import ProfileInfoCard from '@/modules/users/components/ProfileInfoCard.vue'
import SafetyWarningsDisplay from '@/modules/tips/components/SafetyWarningsDisplay.vue'
import SkillLevelDisplay from '@/modules/tips/components/SkillLevelDisplay.vue'
import TipCommentEditor from '@/modules/tips/components/TipCommentEditor.vue'
import TipFavouriteButton from '@/modules/tips/components/TipFavouriteButton.vue'
import TipRelatedStores from '@/modules/tips/components/TipRelatedStores.vue'
import TipVoteButtons from '@/modules/tips/components/TipVoteButtons.vue'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

type Tip = Schema['Tip']['type'] & {
  title?: string | null
  content?: string | null
  imageKeys?: string[] | null
  tagIds?: string[] | null
  skillLevel?: number | null
  timeRequired?: string | null
  budgetImpact?: string | null
  requiredMaterials?: string[] | null
  safetyWarnings?: string[] | null
  published?: boolean | null
  owner?: string | null
}

type TipTag = {
  id: string
  name: string
  slug: string
  color?: string | null
}

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {goBack} = useBackNavigation('/tips')
const {user, checkStatus} = useAuth()
const tipId = (route.params as { id: string }).id

const tip = ref<Tip | null>(null)
const {profile: authorProfile} = useProfileCache(() => tip.value?.owner ?? null)
const tipTags = ref<TipTag[]>([])
const loading = ref(true)
const deleting = ref(false)

const breadcrumbs = ref([
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: '...', disabled: true},
])

const tipSubject = (value: Tip) => subject('Tip', value) as any
const canEdit = computed(() => !!tip.value && can('update', tipSubject(tip.value)))
const canDelete = computed(() => !!tip.value && can('delete', tipSubject(tip.value)))

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

function timeLabel(value: string) {
  const map: Record<string, string> = {
    short: t('tips.timeShort'),
    medium: t('tips.timeMedium'),
    long: t('tips.timeLong'),
  }
  return map[value] ?? value
}

function budgetLabel(value: string) {
  const map: Record<string, string> = {
    saves_money: t('tips.budgetSavesMoney'),
    cheap: t('tips.budgetCheap'),
    average: t('tips.budgetAverage'),
    investment: t('tips.budgetInvestment'),
  }
  return map[value] ?? value
}

async function loadTipTags(currentTip: Tip) {
  if (!currentTip.tagIds?.length) {
    tipTags.value = []
    return
  }

  const {data} = await (client.models as any).TipTag.list()
  const allTags = (data ?? []) as TipTag[]
  tipTags.value = allTags.filter(tag => currentTip.tagIds?.includes(tag.id))
}

async function fetchData() {
  loading.value = true
  try {
    await checkStatus({background: true})
    const {data} = await client.models.Tip.get({id: tipId})
    const loadedTip = data as Tip | null

    if (!loadedTip) {
      tip.value = null
      return
    }

    if (loadedTip.published === false && !can('update', tipSubject(loadedTip))) {
      tip.value = null
      await router.replace('/tips')
      return
    }

    tip.value = loadedTip
    breadcrumbs.value[2].title = loadedTip.title ?? '...'

    await loadTipTags(loadedTip)
  } catch (error) {
    captureHandledError(error, {context: 'TipView.load'})
    console.error('Failed to load tip:', error)
  } finally {
    loading.value = false
  }
}

async function deleteTip() {
  if (!tip.value) return

  deleting.value = true
  try {
    await client.models.Tip.delete({id: tipId}, {authMode: 'userPool'})
    toast.success(t('tips.deleteSuccess'))
    await router.push('/tips')
  } catch (error: any) {
    captureHandledError(error, {context: 'TipView.delete'})
    console.error(error)
    toast.error(`${t('tips.deleteFailed')}: ${error.message || ''}`)
  } finally {
    deleting.value = false
  }
}

onMounted(fetchData)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="loading" class="d-flex align-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="64" color="primary" indeterminate/>
    </div>

    <template v-else-if="tip">
      <div class="d-flex align-center ga-2 mb-4">
        <v-btn prepend-icon="mdi:arrow-left" variant="tonal" @click="goBack">
          {{ t('tips.backToTips') }}
        </v-btn>
      </div>

      <v-row class="mb-6">
        <v-col cols="12" md="9">
          <v-card class="tactile-card h-100" elevation="0">
            <v-card-item class="px-6 pt-4 pb-0">
              <v-card-title class="text-headline-medium font-weight-black text-break px-0 py-0 text-wrap">{{
                  tip.title
                }}
              </v-card-title>
              <v-card-subtitle class="d-flex align-center flex-wrap ga-2 px-0 py-0 mt-1 opacity-100">
                <div class="d-flex align-center ga-1">
                  <v-icon size="13">mdi:calendar-outline</v-icon>
                  <span>{{ formatDate(tip.createdAt) }}</span>
                </div>
                <SkillLevelDisplay :level="tip.skillLevel" compact/>
                <div v-if="tip.timeRequired" class="d-flex align-center ga-1">
                  <v-icon size="13">mdi:clock-outline</v-icon>
                  <span>{{ timeLabel(tip.timeRequired) }}</span>
                </div>
                <div v-if="tip.budgetImpact" class="d-flex align-center ga-1">
                  <v-icon size="13">mdi:currency-eur</v-icon>
                  <span>{{ budgetLabel(tip.budgetImpact) }}</span>
                </div>
              </v-card-subtitle>
              <template #append>
                <div class="d-flex align-center ga-1">
                  <TipFavouriteButton v-if="user" :tip-id="tip.id" compact/>
                  <v-menu v-if="canEdit || canDelete" location="bottom end">
                    <template #activator="{props: menuProps}">
                      <v-btn
                          :aria-label="t('common.moreOptions')"
                          icon="mdi:dots-vertical"
                          size="small"
                          v-bind="menuProps"
                          variant="text"
                      />
                    </template>
                    <v-list density="compact">
                      <v-list-item v-if="canEdit" :title="t('common.edit')" :to="`/tips/${tip.id}/edit`" prepend-icon="mdi:pencil"/>
                      <ConfirmDialog v-if="canDelete" :message="t('tips.deleteConfirm')" @confirm="deleteTip">
                        <template #activator="{props: dialogProps}">
                          <v-list-item :loading="deleting" :title="t('common.delete')" base-color="error"
                                       prepend-icon="mdi:delete" v-bind="dialogProps"/>
                        </template>
                      </ConfirmDialog>
                    </v-list>
                  </v-menu>
                </div>
              </template>
            </v-card-item>

            <v-card-text class="px-6 pt-4 pb-2">
              <v-row v-if="tip.safetyWarnings?.length || tip.requiredMaterials?.length" class="mb-4" dense>
                <v-col v-if="tip.safetyWarnings?.length" cols="12" sm="6">
                  <div class="text-body-small text-medium-emphasis mb-2">{{ t('tips.safetyLabel') }}</div>
                  <SafetyWarningsDisplay :warnings="tip.safetyWarnings"/>
                </v-col>
                <v-col v-if="tip.requiredMaterials?.length" cols="12" sm="6">
                  <div class="text-body-small text-medium-emphasis mb-2">{{ t('tips.fieldMaterials') }}</div>
                  <div class="d-flex flex-wrap ga-1">
                    <v-chip v-for="material in tip.requiredMaterials" :key="material" size="small" variant="outlined">
                      {{ material }}
                    </v-chip>
                  </div>
                </v-col>
              </v-row>

              <div v-if="tipTags.length" class="d-flex flex-wrap ga-1 mb-4">
                <v-chip v-for="tag in tipTags" :key="tag.id" :color="tag.color || undefined" size="small"
                        variant="tonal">
                  {{ tag.name }}
                </v-chip>
              </div>

              <v-divider class="mb-4"/>

              <MarkdownRenderer :content="tip.content ?? ''" class="text-body-large"/>
            </v-card-text>

            <v-card-actions class="px-6 pb-4 pt-2">
              <TipVoteButtons :tip-id="tip.id" class="flex-grow-1"/>
            </v-card-actions>
          </v-card>
        </v-col>

        <v-col cols="12" md="3">
          <div class="d-flex flex-column ga-4">
            <ProfileInfoCard v-if="authorProfile" :profile="authorProfile" :show-edit-button="false"/>
            <v-card v-else-if="tip.owner" class="tactile-card" elevation="0">
              <v-card-text class="pa-6 d-flex flex-column align-center ga-3">
                <v-skeleton-loader height="96" type="avatar" width="96"/>
                <v-skeleton-loader type="text" width="120"/>
                <v-skeleton-loader type="text" width="80"/>
              </v-card-text>
            </v-card>
            <TipRelatedStores v-if="tip.requiredMaterials?.length" :materials="tip.requiredMaterials"/>
          </div>
        </v-col>
      </v-row>

      <CommentSection :parent-id="tipId" :parent-label="tip?.title ?? undefined" parent-field="tipId">
        <template #editor="{ loading: submitting, submit }">
          <TipCommentEditor :loading="submitting" class="mb-6" @submit="submit"/>
        </template>
      </CommentSection>
    </template>

    <NotFoundPage v-else/>
  </v-container>
</template>
