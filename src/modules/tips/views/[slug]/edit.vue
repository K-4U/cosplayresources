<script lang="ts" setup>
definePage({meta: {titleKey: 'pageTitles.tip.edit', action: 'update', subject: 'Tip'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute, useRouter} from 'vue-router'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {useBackNavigation} from '@/composables/useBackNavigation'
import DraftActions from '@/drafts/components/DraftActions.vue'
import DraftLeaveDialog from '@/drafts/components/DraftLeaveDialog.vue'
import DraftNotice from '@/drafts/components/DraftNotice.vue'
import {useDraftPageActions} from '@/drafts/useDraftPageActions'
import {useTipEditor} from '@/modules/tips/composables/useTipEditor'
import {useData} from '@/composables/useData'
import {showCanonicalSlug, findBySlugParam, tipPath} from '@/utils/slugRoute'
import {useAuth} from '@/modules/users/composables/useAuth'
import {TIP_UNPUBLISH_REASONS} from '@/modules/tips/tipFeedbackOptions'
import TipEditorCard from '@/modules/tips/components/TipEditorCard.vue'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const route = useRoute()
const router = useRouter()
const client = useData()
const {user, checkStatus} = useAuth()
const slugParam = String((route.params as { slug?: string }).slug ?? '')
const tipPathBase = ref(`/tips/${encodeURIComponent(slugParam)}`)
const fromAdmin = (route.query.from as string) === 'admin'

const {
  entity, session,
  title, content, tagIds, unansweredTags, skillLevel, timeRequired, budgetImpact,
  requiredMaterials, safetyWarnings, tipTags, tipTagCategories, actionLoading, readyForAutoSave,
  timeRequiredOptions, budgetImpactOptions, errors,
  open, handleImageUpload, saveDraft, publish, unpublish, discardChanges,
} = useTipEditor()

/** A moderator taking somebody else's tip offline says why (the author sees it in a banner); the owner gives none (the Lambda decides the same way). */
const needsUnpublishReason = computed(() => can('review', 'Feedback') && entity.ownerId.value !== user.value?.userId)

// A tip that was never published has no detail page yet, so "back" falls back to the list.
const {goBack: cancelEdit} = useBackNavigation(() => fromAdmin ? '/admin/tips' : !entity.neverPublished.value ? tipPathBase.value : '/tips')

const pageLoading = ref(true)
const tipSubject = (value: { owner?: string | null }) => subject('Tip', value) as any

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: title.value || t('tips.edit.title'), disabled: true},
])

/** First publish lands on the new tip; later publishes go back to where the editor came from. */
const afterPublish = (id: string, created: boolean) => created ? router.push(tipPath({id, slug: entity.live.value?.slug})) : cancelEdit()

// Ctrl/Cmd+S saves and stays; `P` publishes (after a question); the same as the buttons, in the actions dialog too.
const {requestPublish, canPublish, publishing} = useDraftPageActions({session, saveDraft: () => saveDraft(), publish: () => publish(afterPublish), unpublish, discard: discardChanges, back: cancelEdit, unpublishNeedsReason: () => needsUnpublishReason.value})

onMounted(async () => {
  pageLoading.value = true
  try {
    await checkStatus({background: true})

    // The draft, when there is one, opens by default: editing never starts from a stale published version.
    const found = await findBySlugParam<{ id: string; slug?: string | null }>(client, 'Tip', slugParam)
    if (found) {
      tipPathBase.value = tipPath(found)
      showCanonicalSlug(route, found)
    }
    if (await open(found?.id ?? slugParam) === 'notFound') {
      await router.replace('/tips')
      return
    }

    if (!can('update', tipSubject({owner: entity.ownerId.value}))) {
      await router.replace('/403')
      return
    }

    readyForAutoSave.value = true
  } catch (error) {
    captureHandledError(error, {context: 'TipEdit.load'})
    console.error('Failed to load tip:', error)
    await router.replace('/tips')
  } finally {
    pageLoading.value = false
  }
})
</script>

<template>
  <v-container class="py-8">
    <!-- Breadcrumbs on the left, back button on the right -->
    <div class="mb-8 flex items-center justify-between gap-3 max-md:justify-start">
      <AppBreadcrumbs :items="breadcrumbs" class="min-w-0 max-md:hidden" flush/>
      <v-btn class="shrink-0" prepend-icon="mdi:arrow-left" @click="cancelEdit">
        {{ t('common.back') }}
      </v-btn>
    </div>

    <template v-if="!pageLoading">
      <DraftNotice :session="session" :view-path="tipPathBase" @discard="discardChanges"/>

      <TipEditorCard
          v-model:budget-impact="budgetImpact"
          v-model:content="content"
          v-model:required-materials="requiredMaterials"
          v-model:safety-warnings="safetyWarnings"
          v-model:skill-level="skillLevel"
          v-model:tag-ids="tagIds"
          v-model:time-required="timeRequired"
          v-model:title="title"
          v-model:unanswered-tags="unansweredTags"
          :action-loading="actionLoading"
          :budget-impact-options="budgetImpactOptions"
          :errors="errors"
          :card-title="t('tips.edit.title')"
          :on-image-upload="handleImageUpload"
          :session="session"
          :time-required-options="timeRequiredOptions"
          :unpublish-reasons="needsUnpublishReason ? TIP_UNPUBLISH_REASONS : undefined"
          v-model:tip-tags="tipTags"
          :tip-tag-categories="tipTagCategories"
          @discard="discardChanges"
          @unpublish="unpublish($event)"
      >
        <template #actions>
          <DraftActions
              :can-publish="canPublish"
              :publishing="publishing"
              :saving-draft="actionLoading === 'draft'"
              :session="session"
              @publish="requestPublish"
              @save-draft="saveDraft({navigate: cancelEdit})"
          />
        </template>
      </TipEditorCard>
    </template>

    <div v-else class="flex justify-center py-12">
      <v-progress-circular color="primary" indeterminate size="48"/>
    </div>

    <DraftLeaveDialog :session="session"/>
  </v-container>
</template>
