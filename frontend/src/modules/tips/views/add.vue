<script setup lang="ts">
definePage({meta: {action: 'create', subject: 'Tip'}})
import {computed, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {useTipEditor} from '@/modules/tips/composables/useTipEditor'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useSettingsStore} from '@/stores/settings'
import TipEditorCard from '@/modules/tips/components/TipEditorCard.vue'
import type {WizardData} from '@/modules/tips/components/TipAddWizard.vue'
import TipAddWizard from '@/modules/tips/components/TipAddWizard.vue'

const {t} = useI18n()
const {checkStatus} = useAuth()
const settings = useSettingsStore()

const {
  title, content, tagIds, skillLevel, timeRequired, budgetImpact,
  requiredMaterials, safetyWarnings, tipTags, actionLoading, savedTipId,
  readyForAutoSave, timeRequiredOptions, budgetImpactOptions, canPublish,
  saveStatus, loadTipTags, handleImageUpload, runSave,
} = useTipEditor()

// When the autosave creates the tip for the first time, silently update
// the URL so a refresh lands on the edit page rather than a blank add page.
watch(savedTipId, (newId, oldId) => {
  if (newId && !oldId && window.location.pathname === '/tips/add') {
    window.history.replaceState({}, '', `/tips/${newId}/edit`)
  }
})

const wizardRef = ref<InstanceType<typeof TipAddWizard> | null>(null)
const wizardDone = ref(false)

const showWizard = computed(() => !settings.tipWizardDisabled && !wizardDone.value)

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: t('tips.shareBreadcrumb'), disabled: true},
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
  await loadTipTags()
  // Auto-save starts only after wizard completes (or immediately if wizard is disabled)
  if (settings.tipWizardDisabled) {
    readyForAutoSave.value = true
  }
})
</script>

<template>
  <v-container class="py-8">
    <AppBreadcrumbs :items="breadcrumbs"/>

    <!-- Wizard layout: wizard left, Gale right (desktop only) -->
    <v-row v-if="showWizard" align="stretch" class="mt-2">
      <v-col cols="12" lg="8">
        <TipAddWizard
            ref="wizardRef"
            :budget-impact-options="budgetImpactOptions"
            :time-required-options="timeRequiredOptions"
            :tip-tags="tipTags"
            @complete="onWizardComplete"
        />
        <div class="text-center mt-4">
          <v-btn
              class="text-body-small text-medium-emphasis px-0"
              density="comfortable"
              variant="text"
              @click="skipWizardExternal"
          >
            {{ t('tips.wizard.skipWizard') }} →
          </v-btn>
        </div>
      </v-col>
      <v-col class="d-none d-lg-flex align-end justify-center pa-0" cols="4">
        <img :alt="t('common.galeAlt')" class="gale-character" src="/gale.png"/>
      </v-col>
    </v-row>

    <!-- Editor layout: centered single column -->
    <v-row v-else justify="center">
      <v-col cols="12" md="8">
        <TipEditorCard
            v-model:budget-impact="budgetImpact"
            v-model:content="content"
            v-model:required-materials="requiredMaterials"
            v-model:safety-warnings="safetyWarnings"
            v-model:skill-level="skillLevel"
            v-model:tag-ids="tagIds"
            v-model:time-required="timeRequired"
            v-model:title="title"
            :action-loading="actionLoading"
            :budget-impact-options="budgetImpactOptions"
            :can-publish="canPublish"
            :card-title="t('tips.shareTitle')"
            :on-image-upload="handleImageUpload"
            :save-status="saveStatus"
            :time-required-options="timeRequiredOptions"
            :tip-tags="tipTags"
        >
          <template #actions>
            <v-btn to="/tips" variant="text">
              {{ t('common.cancel') }}
            </v-btn>
            <v-spacer/>
            <v-btn :loading="actionLoading === 'draft'" variant="outlined"
                   @click="runSave(false, {draftUrlOnly: true})">
              {{ t('tips.saveDraft') }}
            </v-btn>
            <v-btn :disabled="!canPublish" :loading="actionLoading === 'publish'"
                   color="primary" @click="runSave(true)">
              {{ t('tips.publish') }}
            </v-btn>
          </template>
        </TipEditorCard>
      </v-col>
    </v-row>

  </v-container>
</template>

<style scoped>
.gale-character {
  width: 100%;
  max-height: 70vh;
  object-fit: contain;
  object-position: bottom center;
}
</style>
