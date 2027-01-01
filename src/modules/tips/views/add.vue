<script setup lang="ts">
definePage({meta: {titleKey: 'pageTitles.tip.add', action: 'create', subject: 'Tip'}})
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {useTipEditor} from '@/modules/tips/composables/useTipEditor'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useSettings} from '@/composables/useSettings'
import {TIPS_MODULE_KEY, TIPS_SETTINGS} from '@/modules/tips'
import TipEditorCard from '@/modules/tips/components/TipEditorCard.vue'
import type {WizardData} from '@/modules/tips/composables/useTipWizardForm'
import TipAddWizard from '@/modules/tips/components/TipAddWizard.vue'
import LeaveWithoutSavingDialog from '@/components/ui/LeaveWithoutSavingDialog.vue'
import {useUnsavedChangesGuard} from '@/composables/useUnsavedChangesGuard'
import DraftActions from '@/drafts/components/DraftActions.vue'
import {tipPath} from '@/utils/slugRoute'
import {useDraftAddressSync} from '@/drafts/useDraftActions'
import DraftLeaveDialog from '@/drafts/components/DraftLeaveDialog.vue'
import {useDraftPageActions} from '@/drafts/useDraftPageActions'

const {t} = useI18n()
const router = useRouter()
const {checkStatus} = useAuth()
const settings = useSettings(TIPS_MODULE_KEY, TIPS_SETTINGS)

const {
  entity, session,
  title, content, tagIds, unansweredTags, skillLevel, timeRequired, budgetImpact,
  requiredMaterials, safetyWarnings, tipTags, tipTagCategories, actionLoading,
  readyForAutoSave, timeRequiredOptions, budgetImpactOptions, errors,
  handleImageUpload, saveDraft, publish, unpublish, discardChanges,
} = useTipEditor()

// A refresh after the first autosave lands on the edit page (which opens the draft), not on a blank add page.
useDraftAddressSync(session, '/tips/add', (id, slug) => `/tips/${slug || id}/edit`)

const wizardRef = ref<InstanceType<typeof TipAddWizard> | null>(null)
const wizardDone = ref(false)

const showWizard = computed(() => !settings.wizardDisabled && !wizardDone.value)

/** Anything entered in the wizard so far: it only lives in this page until the wizard is done, so leaving loses it. */
function wizardHasAnswers() {
  const data = wizardRef.value?.collectData()
  return !!data && !!(
    data.title || data.tagIds.length || data.skillLevel !== null || data.timeRequired || data.budgetImpact
    || data.safetyWarnings.length || data.requiredMaterials.length
  )
}

// "Skip wizard" and finishing carry the answers into the editor (wizardDone), so they never trigger this.
const {leaveDialogOpen, stay: stayInWizard, leave: leaveWizard} = useUnsavedChangesGuard(() => showWizard.value && wizardHasAnswers())

/** A new tip lands on its page once published. */
const afterPublish = (id: string) => router.push(tipPath({id, slug: entity.live.value?.slug}))

// The editor's actions; none while the wizard still has the page (nothing is in the draft yet).
const {requestPublish, canPublish, publishing} = useDraftPageActions({
  session,
  saveDraft: () => saveDraft(),
  publish: () => publish(afterPublish),
  unpublish,
  discard: discardChanges,
  back: () => router.push('/tips'),
  available: () => !showWizard.value,
})

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: t('tips.share.breadcrumb'), disabled: true},
])

function onWizardComplete(data: WizardData) {
  title.value = data.title
  tagIds.value = data.tagIds
  skillLevel.value = data.skillLevel
  timeRequired.value = data.timeRequired
  budgetImpact.value = data.budgetImpact
  requiredMaterials.value = data.requiredMaterials
  safetyWarnings.value = data.safetyWarnings
  wizardDone.value = true
  readyForAutoSave.value = true
}

function onWizardSkip(partial: WizardData) {
  // Carry over anything the user typed before skipping
  if (partial.title) title.value = partial.title
  if (partial.tagIds.length) tagIds.value = partial.tagIds
  if (partial.skillLevel !== null) skillLevel.value = partial.skillLevel
  if (partial.timeRequired) timeRequired.value = partial.timeRequired
  if (partial.budgetImpact) budgetImpact.value = partial.budgetImpact
  if (partial.requiredMaterials.length) requiredMaterials.value = partial.requiredMaterials
  if (partial.safetyWarnings.length) safetyWarnings.value = partial.safetyWarnings
  wizardDone.value = true
  readyForAutoSave.value = true
}

function skipWizardExternal() {
  const partial: WizardData = wizardRef.value?.collectData() ?? {
    title: '', tagIds: [], skillLevel: null, timeRequired: null,
    budgetImpact: null, safetyWarnings: [], requiredMaterials: [],
  }
  onWizardSkip(partial)
}

onMounted(async () => {
  await checkStatus({background: true})
  // Auto-save starts only after wizard completes (or immediately if wizard is disabled)
  if (settings.wizardDisabled) {
    readyForAutoSave.value = true
  }
})
</script>

<template>
  <v-container class="py-8">
    <!-- Breadcrumbs on the left, back button on the right -->
    <div class="mb-8 flex items-center justify-between gap-3 max-md:justify-start">
      <AppBreadcrumbs :items="breadcrumbs" class="min-w-0 max-md:hidden" flush/>
      <v-btn class="shrink-0" prepend-icon="mdi:arrow-left" to="/tips">
        {{ t('tips.backToTips') }}
      </v-btn>
    </div>

    <h1 v-if="showWizard" class="sr-only">{{ t('tips.addTip') }}</h1>

    <!-- Wizard layout: wizard left, Gale right (desktop only) -->
    <v-row v-if="showWizard" align="stretch" class="mt-2">
      <v-col cols="12" lg="8">
        <TipAddWizard
            ref="wizardRef"
            :budget-impact-options="budgetImpactOptions"
            :time-required-options="timeRequiredOptions"
            v-model:tip-tags="tipTags"
            :tip-tag-categories="tipTagCategories"
            @complete="onWizardComplete"
        />
        <!-- The summary is the last step: nothing left to skip. -->
        <div v-if="!wizardRef?.isLastStep" class="mt-4 text-center">
          <v-btn
              append-icon="mdi:arrow-right"
              density="comfortable"
              @click="skipWizardExternal"
          >
            {{ t('tips.wizard.skip.wizard.label') }}
          </v-btn>
          <p class="mt-2 mb-0 text-sm text-medium-emphasis">{{ t('tips.wizard.skip.wizard.hint') }}</p>
        </div>
      </v-col>
      <v-col class="hidden lg:flex items-end justify-center p-0" cols="4">
        <img :alt="t('common.galeAlt')" class="max-h-[70vh] w-full object-contain object-bottom" src="/gale.png"/>
      </v-col>
    </v-row>

    <!-- Editor layout: one full-width card -->
    <template v-else>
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
          :card-title="t('tips.share.title')"
          :on-image-upload="handleImageUpload"
          :session="session"
          :time-required-options="timeRequiredOptions"
          v-model:tip-tags="tipTags"
          :tip-tag-categories="tipTagCategories"
          @discard="discardChanges"
          @unpublish="unpublish"
      >

        <template #actions>
          <DraftActions
              :can-publish="canPublish"
              :publishing="publishing"
              :saving-draft="actionLoading === 'draft'"
              :session="session"
              @publish="requestPublish"
              @save-draft="saveDraft()"
          />
        </template>
      </TipEditorCard>
    </template>

    <DraftLeaveDialog :session="session"/>
    <LeaveWithoutSavingDialog
        v-model="leaveDialogOpen"
        :leave-label="t('tips.wizard.leave.leave')"
        :stay-label="t('tips.wizard.leave.stay')"
        :text="t('tips.wizard.leave.text')"
        :title="t('tips.wizard.leave.title')"
        @leave="leaveWizard"
        @stay="stayInWizard"
    />
  </v-container>
</template>
