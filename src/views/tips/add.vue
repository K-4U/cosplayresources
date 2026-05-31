<script setup lang="ts">
import {computed, onMounted} from 'vue'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import {useTipEditor} from '../../composables/useTipEditor'
import {useAuth} from '../../modules/auth/composables/useAuth'
import TipEditorCard from '../../modules/tips/components/TipEditorCard.vue'

const {t} = useI18n()
const {checkStatus} = useAuth()

const {
  title, content, tagIds, skillLevel, timeRequired, budgetImpact,
  requiredMaterials, safetyWarnings, tipTags, actionLoading,
  readyForAutoSave, timeRequiredOptions, budgetImpactOptions, canPublish,
  saveStatus, loadTipTags, handleImageUpload, runSave,
} = useTipEditor()

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: t('tips.shareBreadcrumb'), disabled: true},
])

onMounted(async () => {
  await checkStatus({background: true})
  await loadTipTags()
  readyForAutoSave.value = true
})
</script>

<template>
  <v-container class="py-8">
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row justify="center">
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
            <v-btn class="text-none" to="/tips" variant="text">
              {{ t('common.cancel') }}
            </v-btn>
            <v-spacer/>
            <v-btn :loading="actionLoading === 'draft'" class="text-none" variant="outlined"
                   @click="runSave(false)">
              {{ t('tips.saveDraft') }}
            </v-btn>
            <v-btn :disabled="!canPublish" :loading="actionLoading === 'publish'" class="text-none"
                   color="primary" variant="flat" @click="runSave(true)">
              {{ t('tips.publish') }}
            </v-btn>
          </template>
        </TipEditorCard>
      </v-col>
    </v-row>
  </v-container>
</template>

