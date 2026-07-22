<script lang="ts" setup>
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import type {SaveAction} from '../composables/useTipEditor'
import MarkdownEditor from '../../../components/ui/MarkdownEditor.vue'
import TagSelector from '../../../components/ui/TagSelector.vue'
import MaterialsInput from './MaterialsInput.vue'
import SafetyWarningsInput from './SafetyWarningsInput.vue'
import SkillLevelInput from './SkillLevelInput.vue'

type TipTagRecord = Schema['TipTag']['type']

interface ExtendedOption {
  title: string
  value: string
  iconText?: string
  iconColor?: string
  iconCount?: number
}

const {t} = useI18n()

defineProps<{
  cardTitle: string
  saveStatus: { icon: string; color: string; text: string }
  actionLoading: SaveAction
  canPublish: boolean
  tipTags: TipTagRecord[]
  timeRequiredOptions: ExtendedOption[]
  budgetImpactOptions: ExtendedOption[]
  onImageUpload: (file: File) => Promise<string>
}>()

const title = defineModel<string>('title', {default: ''})
const content = defineModel<string>('content', {default: ''})
const tagIds = defineModel<string[]>('tagIds', {default: () => []})
const skillLevel = defineModel<number | null>('skillLevel', {default: null})
const timeRequired = defineModel<string | null>('timeRequired', {default: null})
const budgetImpact = defineModel<string | null>('budgetImpact', {default: null})
const requiredMaterials = defineModel<string[]>('requiredMaterials', {default: () => []})
const safetyWarnings = defineModel<string[]>('safetyWarnings', {default: () => []})
</script>

<template>
  <v-card class="tactile-card" elevation="0">
    <v-card-title class="d-flex align-center justify-space-between flex-wrap ga-3 pa-6">
      <span class="text-headline-medium">{{ cardTitle }}</span>
      <div class="d-flex align-center ga-2 text-body-small">
        <v-icon :color="saveStatus.color" size="16">{{ saveStatus.icon }}</v-icon>
        <span :class="`text-${saveStatus.color}`">{{ saveStatus.text }}</span>
      </div>
    </v-card-title>

    <v-card-text>
      <v-form>
        <v-text-field
            v-model="title"
            :label="t('tips.fieldProblem')"
            class="mb-4"
            variant="outlined"
        />

        <TagSelector
            v-model="tagIds"
            :label="t('tips.fieldTags')"
            :tags="tipTags as any"
            class="mb-4"
        />

        <div class="mb-4">
          <SkillLevelInput v-model="skillLevel"/>
        </div>

        <div class="mb-2">
          <div class="text-body-small text-medium-emphasis mb-1">{{ t('tips.fieldTimeRequired') }}</div>
          <v-chip-group
              :model-value="timeRequired"
              color="primary"
              @update:model-value="timeRequired = $event ?? null"
          >
            <v-chip
                v-for="opt in timeRequiredOptions"
                :key="opt.value"
                :value="opt.value"
                filter
                variant="tonal"
            >
              <v-icon v-for="n in (opt.iconCount ?? 1)" :key="n" size="13">mdi:clock-outline</v-icon>
              <span class="ms-1">{{ opt.title }}</span>
            </v-chip>
          </v-chip-group>
        </div>

        <div class="mb-4">
          <div class="text-body-small text-medium-emphasis mb-1">{{ t('tips.fieldBudgetImpact') }}</div>
          <v-chip-group
              :model-value="budgetImpact"
              color="primary"
              @update:model-value="budgetImpact = $event ?? null"
          >
            <v-chip
                v-for="opt in budgetImpactOptions"
                :key="opt.value"
                :value="opt.value"
                filter
                variant="tonal"
            >
              <span
                  v-if="opt.iconText"
                  :style="opt.iconColor ? {color: opt.iconColor, fontWeight: 'bold'} : {fontWeight: 'bold'}"
                  class="me-1"
              >{{ opt.iconText }}</span>
              {{ opt.title }}
            </v-chip>
          </v-chip-group>
        </div>

        <MaterialsInput v-model="requiredMaterials" class="mb-4"/>
        <SafetyWarningsInput v-model="safetyWarnings" class="mb-4"/>

        <div class="text-body-small text-medium-emphasis mb-1">{{ t('tips.fieldContent') }}</div>
        <MarkdownEditor
            v-model="content"
            :allow-images="true"
            :aria-label="t('tips.fieldContent')"
            :disabled="actionLoading !== null && actionLoading !== 'delete'"
            :on-image-upload="onImageUpload"
            :placeholder="t('tips.fieldContent')"
            class="mb-6"
        />
      </v-form>
    </v-card-text>

    <v-card-actions class="px-6 pb-6 pt-0">
      <slot :action-loading="actionLoading" :can-publish="canPublish" name="actions"/>
    </v-card-actions>
  </v-card>
</template>
