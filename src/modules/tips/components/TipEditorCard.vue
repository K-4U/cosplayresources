<script lang="ts" setup>
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import type {SaveAction, TipEditorErrors} from '../composables/useTipEditor'
import MarkdownEditor from '../../../components/ui/MarkdownEditor.vue'
import TagSelector from '../../../components/ui/TagSelector.vue'
import MaterialsInput from './MaterialsInput.vue'
import SafetyWarningsInput from './SafetyWarningsInput.vue'
import SkillLevelInput from './SkillLevelInput.vue'
import TapedSectionCard from '@/components/layout/TapedSectionCard.vue'

type TipTagRecord = Schema['TipTag']['type']

interface ExtendedOption {
  title: string
  value: string
  iconText?: string
  color?: string
  iconCount?: number
}

const {t, locale} = useI18n()

const props = defineProps<{
  cardTitle: string
  saveStatus: { icon: string; color: string; text: string }
  published: boolean
  lastSavedAt: Date | null
  actionLoading: SaveAction
  errors: TipEditorErrors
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

const wordCount = computed(() => content.value.trim() ? content.value.trim().split(/\s+/).length : 0)
const hasErrors = computed(() => Object.keys(props.errors).length > 0)
const savedAtTime = computed(() => props.lastSavedAt?.toLocaleTimeString(locale.value, {hour: '2-digit', minute: '2-digit'}) ?? '')
</script>

<template>
  <div>
    <header class="mb-6 flex flex-wrap items-start justify-between gap-3">
      <h1 class="m-0 text-3xl leading-tight font-bold break-words md:text-4xl">{{ cardTitle }}</h1>
      <div class="flex flex-wrap items-center gap-3">
        <div aria-live="polite" class="flex items-center gap-2 text-xs">
          <v-icon :color="saveStatus.color" size="16">{{ saveStatus.icon }}</v-icon>
          <span :class="`text-${saveStatus.color}`">{{ saveStatus.text }}</span>
        </div>
        <div :aria-label="t('tips.editorActions')" class="flex items-center gap-2 max-md:hidden" role="group">
          <slot :action-loading="actionLoading" name="actions"/>
        </div>
      </div>
    </header>

    <!-- Writing on the left, the details of the tip in a fixed sidebar on the right; one column below lg, in task order. -->
    <v-form>
      <div class="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div class="wired-stack max-lg:wired-stack-tail flex min-w-0 flex-col gap-8 max-lg:contents">
          <TapedSectionCard :title="t('tips.editorBasics')" class="max-lg:order-1" icon="mdi:lightbulb-on-outline" tape-seed="tip-edit-basics">
            <v-text-field
                v-model="title"
                :error-messages="errors.title"
                :label="t('tips.fieldProblem')"
                hide-details="auto"
                variant="outlined"
            />
            <p class="m-0 mt-2 flex items-center gap-1.5 text-xs text-medium-emphasis">
              <v-icon color="info" size="15">mdi:information-outline</v-icon>
              {{ t('tips.fieldProblemHint') }}
            </p>
          </TapedSectionCard>

          <TapedSectionCard :title="t('tips.fieldContent')" class="max-lg:order-2" icon="mdi:text-box-edit-outline">
            <MarkdownEditor
                v-model="content"
                :allow-images="true"
                :aria-label="t('tips.fieldContent')"
                :disabled="actionLoading !== null && actionLoading !== 'delete'"
                :on-image-upload="onImageUpload"
                :placeholder="t('tips.fieldContent')"
            />
            <p v-if="errors.content" class="m-0 mt-2 text-sm text-error" role="alert">{{ errors.content }}</p>
            <p class="m-0 mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-medium-emphasis">
              <span>{{ t('tips.wordCount', wordCount) }}</span>
              <template v-if="savedAtTime">
                <span aria-hidden="true">•</span>
                <span class="inline-flex items-center gap-1">
                  <v-icon size="14">mdi:cloud-check-outline</v-icon>
                  {{ t('tips.savedAt', {time: savedAtTime}) }}
                </span>
              </template>
            </p>
          </TapedSectionCard>

          <TapedSectionCard :title="t('tips.fieldSafetyWarnings')" class="max-lg:order-4" icon="mdi:shield-alert-outline">
            <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ t('tips.editorSafetyHint') }}</p>

            <SafetyWarningsInput v-model="safetyWarnings" :error-message="errors.safetyWarnings"/>
          </TapedSectionCard>
        </div>

        <div class="wired-stack flex min-w-0 flex-col gap-8 max-lg:contents">
          <TapedSectionCard :title="t('tips.editorClassification')" class="max-lg:order-3" icon="mdi:gauge" tape-from="lg" tape-seed="tip-edit-classification">
            <div class="mb-4">
              <SkillLevelInput v-model="skillLevel" :error-message="errors.skillLevel"/>
            </div>

            <v-select
                :items="timeRequiredOptions"
                :label="t('tips.fieldTimeRequired')"
                :model-value="timeRequired"
                class="mb-4"
                clearable
                hide-details
                prepend-inner-icon="mdi:clock-outline"
                variant="outlined"
                @update:model-value="timeRequired = $event ?? null"
            />

            <v-select
                :items="budgetImpactOptions"
                :label="t('tips.fieldBudgetImpact')"
                :model-value="budgetImpact"
                clearable
                hide-details
                prepend-inner-icon="mdi:currency-eur"
                variant="outlined"
                @update:model-value="budgetImpact = $event ?? null"
            />
          </TapedSectionCard>

          <TapedSectionCard :title="t('tips.editorTagsMaterials')" class="max-lg:order-5" icon="mdi:tag-multiple-outline">
            <TagSelector
                v-model="tagIds"
                :label="t('tips.fieldTags')"
                :tags="tipTags as any"
                class="mb-4"
            />

            <MaterialsInput v-model="requiredMaterials"/>
          </TapedSectionCard>

          <TapedSectionCard :title="t('tips.editorPublication')" class="max-lg:order-6" icon="mdi:publish">
            <div
                :class="published ? 'border-secondary/40 bg-secondary/10' : 'border-warning/50 bg-warning/10'"
                class="rounded-lg border p-3"
            >
              <p class="m-0 text-sm font-bold">{{ t('tips.publicationStatus') }}: {{ published ? t('tips.published') : t('tips.draft') }}</p>
              <p class="m-0 mt-0.5 text-xs text-medium-emphasis">
                {{ published ? t('tips.publicationHintPublished') : t('tips.publicationHintDraft') }}
              </p>
            </div>

            <p v-if="hasErrors" class="m-0 mt-3 text-xs text-error" role="alert">{{ t('tips.publishNeeds') }}</p>

            <div :aria-label="t('tips.editorPublication')" class="mt-4 flex flex-col gap-2 max-md:hidden [&_.v-btn]:w-full" role="group">
              <slot :action-loading="actionLoading" name="actions"/>
            </div>

            <div v-if="$slots.danger" class="mt-4 border-t border-dashed border-line-strong pt-4 [&_.v-btn]:w-full">
              <slot name="danger"/>
            </div>
          </TapedSectionCard>
        </div>
      </div>
    </v-form>

    <!-- Phones only: sticks to the bottom of the screen so Save draft and Publish stay reachable. Larger screens use the header and the Publicatie card. -->
    <div :aria-label="t('tips.editorActions')" class="paper sticky bottom-3 z-10 mt-8 flex items-center gap-1.5 px-4 py-3 md:hidden [&_.v-btn]:h-10 [&_.v-btn]:px-3 [&_.v-btn]:text-sm" role="group">
      <slot name="cancel"/>
      <v-spacer/>
      <slot :action-loading="actionLoading" name="actions"/>
    </div>
  </div>
</template>
