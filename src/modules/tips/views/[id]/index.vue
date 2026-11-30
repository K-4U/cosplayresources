<script lang="ts" setup>
definePage({meta: {action: 'read', subject: 'Tip'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref, useId} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useDisplay} from 'vuetify'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import NotFoundPage from '@/components/ui/NotFoundPage.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import WashiTape from '@/components/ui/WashiTape.vue'
import {useBackNavigation} from '@/composables/useBackNavigation'
import {useData} from '@/composables/useData'
import {useProfileCache} from '@/composables/useProfileCache'
import {useAuth} from '@/modules/users/composables/useAuth'
import CommentSection from '@/modules/comments/components/CommentSection.vue'
import ContributorCard from '@/modules/users/components/ContributorCard.vue'
import SafetyWarningsDisplay from '@/modules/tips/components/SafetyWarningsDisplay.vue'
import TipCommentEditor from '@/modules/tips/components/TipCommentEditor.vue'
import TipDetailsCard from '@/modules/tips/components/TipDetailsCard.vue'
import TipFavouriteButton from '@/modules/tips/components/TipFavouriteButton.vue'
import TipRelatedStores from '@/modules/tips/components/TipRelatedStores.vue'
import TipRelatedTipsCard from '@/modules/tips/components/TipRelatedTipsCard.vue'
import TipVoteButtons from '@/modules/tips/components/TipVoteButtons.vue'
import BottomSheetMenu from '@/components/ui/BottomSheetMenu.vue'
import {useToastStore} from '@/stores/toast'
import {wasEdited} from '@/utils/dateFormat'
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
const {mdAndUp} = useDisplay()
const warningsLabelId = useId()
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

/** A tip only counts as updated when it was edited well after it was posted, so quick touch-ups stay quiet. */
const EDITED_AFTER_MS = 60 * 60 * 1000
const edited = computed(() => !!tip.value && wasEdited(tip.value.createdAt, tip.value.updatedAt, EDITED_AFTER_MS))

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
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
    <!-- Breadcrumbs on the left, back button on the right -->
    <div class="mb-8 flex flex-wrap items-center justify-between gap-3">
      <AppBreadcrumbs :items="breadcrumbs" flush/>
      <v-btn v-if="tip && !loading" prepend-icon="mdi:arrow-left" @click="goBack">
        {{ t('tips.backToTips') }}
      </v-btn>
    </div>

    <div v-if="loading" class="flex min-h-60 items-center justify-center">
      <v-progress-circular :size="64" color="primary" indeterminate/>
    </div>

    <div v-else-if="tip" class="grid grid-cols-1 items-start gap-8 md:grid-cols-12">
      <!-- Main column -->
      <div class="wired-stack max-md:wired-stack-tail flex flex-col gap-8 md:col-span-8">
        <!-- Tape sits outside the card: v-card clips its overflow, so tape inside it would be cut off. -->
        <div class="relative">
          <WashiTape :label="tip.published === false ? t('tips.draftChip') : undefined" :seed="tip.id"/>
          <v-card class="p-6 md:p-8">
            <header class="flex items-start justify-between gap-4">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-bold tracking-widest text-primary uppercase">{{ t('tips.profileLabel') }}</span>
                  <v-chip v-if="tip.published === false" color="warning" size="x-small" variant="tonal">{{ t('tips.draftChip') }}</v-chip>
                </div>
                <h1 class="mt-1 mb-0 text-3xl leading-tight font-bold break-words md:text-4xl">{{ tip.title }}</h1>
              </div>

              <div class="flex shrink-0 items-center gap-1">
                <TipFavouriteButton v-if="user" :tip-id="tip.id" compact/>
                <BottomSheetMenu v-if="canEdit || canDelete" :title="t('common.moreOptions')" location="bottom end">
                  <template #activator="{props: menuProps}">
                    <v-btn variant="text" :aria-label="t('common.moreOptions')" icon="mdi:dots-vertical" size="small" v-bind="menuProps"/>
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
                </BottomSheetMenu>
              </div>
            </header>

            <!-- Date -->
            <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line/60 pb-4 text-sm text-medium-emphasis">
              <span class="inline-flex items-center gap-1.5">
                <v-icon size="16">mdi:calendar-outline</v-icon>
                <time :datetime="tip.createdAt">{{ formatDate(tip.createdAt) }}</time>
              </span>
              <template v-if="edited">
                <span aria-hidden="true">•</span>
                <RelativeDate :date="tip.updatedAt" :prefix="t('common.updated')"/>
              </template>
            </div>

            <ul v-if="tipTags.length" :aria-label="t('tips.fieldTags')" class="m-0 mt-5 flex list-none flex-wrap gap-2 p-0">
              <li v-for="tag in tipTags" :key="tag.id">
                <v-chip :color="tag.color || undefined" size="small" variant="tonal">{{ tag.name }}</v-chip>
              </li>
            </ul>

            <div
                v-if="tip.safetyWarnings?.length"
                :aria-labelledby="warningsLabelId"
                class="mt-5 rounded-lg border border-warning/50 bg-warning/10 p-4"
                role="group"
            >
              <p :id="warningsLabelId" class="m-0 mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
                <v-icon color="warning" size="16">mdi:shield-alert-outline</v-icon>
                {{ t('tips.safetyLabel') }}
              </p>
              <SafetyWarningsDisplay :warnings="tip.safetyWarnings"/>
            </div>

            <div class="my-6 border-t-2 border-dashed border-line"/>
            <MarkdownRenderer :content="tip.content ?? ''" :heading-offset="1" class="text-base"/>

            <div class="mt-8 border-t border-line pt-6">
              <TipVoteButtons :tip-id="tip.id"/>
            </div>
          </v-card>
        </div>

        <!-- Below the article on small screens, where the sidebar would otherwise end up after the comments. -->
        <TipDetailsCard v-if="!mdAndUp" :tip="tip"/>

        <CommentSection :parent-id="tipId" :parent-label="tip?.title ?? undefined" parent-field="tipId">
          <template #editor="{ loading: submitting, submit }">
            <TipCommentEditor :loading="submitting" class="mb-6" @submit="submit"/>
          </template>
        </CommentSection>
      </div>

      <!-- Sidebar -->
      <aside :aria-label="t('tips.sidebarLabel')" class="wired-stack flex flex-col gap-6 [--wire-gap:1.5rem] md:col-span-4">
        <TipDetailsCard v-if="mdAndUp" :tip="tip"/>

        <ContributorCard v-if="authorProfile" :profile="authorProfile"/>
        <v-card v-else-if="tip.owner">
          <v-card-text class="p-6 flex flex-col items-center gap-3">
            <v-skeleton-loader height="96" type="avatar" width="96"/>
            <v-skeleton-loader type="text" width="120"/>
            <v-skeleton-loader type="text" width="80"/>
          </v-card-text>
        </v-card>

        <TipRelatedStores v-if="tip.requiredMaterials?.length" :materials="tip.requiredMaterials"/>
        <TipRelatedTipsCard :tags="tipTags" :tip="tip"/>
      </aside>
    </div>

    <NotFoundPage v-else/>
  </v-container>
</template>
