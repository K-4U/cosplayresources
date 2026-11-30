<script lang="ts" setup>
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import type {SaveAction, TipEditorErrors} from '../composables/useTipEditor'
import BottomSheetSelect from '../../../components/ui/BottomSheetSelect.vue'
import MarkdownEditor from '../../../components/ui/MarkdownEditor.vue'
import TagPicker from '../../../components/ui/TagPicker.vue'
import {useCreateTag} from '@/composables/useCreateTag'
import {useTagUsage} from '@/composables/useTagUsage'
import MaterialsInput from './MaterialsInput.vue'
import SafetyWarningsInput from './SafetyWarningsInput.vue'
import SkillLevelInput from './SkillLevelInput.vue'
import EditorSection from '../../../components/ui/EditorSection.vue'
import TipOverviewCard from './TipOverviewCard.vue'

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
  timeRequiredOptions: ExtendedOption[]
  budgetImpactOptions: ExtendedOption[]
  onImageUpload: (file: File) => Promise<string>
}>()

const title = defineModel<string>('title', {default: ''})
const content = defineModel<string>('content', {default: ''})
const tipTags = defineModel<TipTagRecord[]>('tipTags', {required: true})
const tagIds = defineModel<string[]>('tagIds', {default: () => []})
const skillLevel = defineModel<number | null>('skillLevel', {default: null})
const timeRequired = defineModel<string | null>('timeRequired', {default: null})
const budgetImpact = defineModel<string | null>('budgetImpact', {default: null})
const requiredMaterials = defineModel<string[]>('requiredMaterials', {default: () => []})
const safetyWarnings = defineModel<string[]>('safetyWarnings', {default: () => []})

const {usage} = useTagUsage('Tip')
const {createTag} = useCreateTag('TipTag', tipTags, tagIds)

const wordCount = computed(() => content.value.trim() ? content.value.trim().split(/\s+/).length : 0)
const hasErrors = computed(() => Object.keys(props.errors).length > 0)
const savedAtTime = computed(() => props.lastSavedAt?.toLocaleTimeString(locale.value, {hour: '2-digit', minute: '2-digit'}) ?? '')
</script>

<template>
  <div>
    <header class="mb-6 flex flex-wrap items-start justify-between gap-3">
      <h1 class="m-0 text-3xl leading-tight font-bold break-words md:text-4xl">{{ cardTitle }}</h1>
      <div aria-live="polite" class="flex items-center gap-2 text-xs">
        <v-icon :color="saveStatus.color" size="16">{{ saveStatus.icon }}</v-icon>
        <span :class="`text-${saveStatus.color}`">{{ saveStatus.text }}</span>
      </div>
    </header>

    <!-- The tip on the left, in task order; from lg a sticky sidebar on the right with the overview and the publication card. -->
    <v-form>
      <div class="editor-layout">
        <div class="editor-main">
          <EditorSection :title="t('tips.editorBasics')" icon="mdi:lightbulb-on-outline" tape-seed="tip-edit-basics">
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

            <h3 class="mt-6 mb-1 text-base font-semibold">{{ t('tips.fieldTags') }}</h3>
            <TagPicker
                v-model="tagIds"
                :hint="t('tips.wizard.step2Hint')"
                :label="t('tips.fieldTags')"
                :options="tipTags"
                :usage="usage"
                @create="createTag"
            />
          </EditorSection>

          <EditorSection :title="t('tips.fieldContent')" icon="mdi:text-box-edit-outline">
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
          </EditorSection>

          <EditorSection :title="t('tips.fieldMaterials')" icon="mdi:puzzle-outline">
            <MaterialsInput v-model="requiredMaterials"/>
          </EditorSection>

          <EditorSection :title="t('tips.editorClassification')" icon="mdi:gauge">
            <div class="mb-4">
              <SkillLevelInput v-model="skillLevel" :error-message="errors.skillLevel"/>
            </div>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <BottomSheetSelect
                  :items="timeRequiredOptions"
                  :label="t('tips.fieldTimeRequired')"
                  :model-value="timeRequired"
                  clearable
                  hide-details
                  prepend-inner-icon="mdi:clock-outline"
                  variant="outlined"
                  @update:model-value="timeRequired = $event"
              />

              <BottomSheetSelect
                  :items="budgetImpactOptions"
                  :label="t('tips.fieldBudgetImpact')"
                  :model-value="budgetImpact"
                  clearable
                  hide-details
                  prepend-inner-icon="mdi:currency-eur"
                  variant="outlined"
                  @update:model-value="budgetImpact = $event"
              />
            </div>
          </EditorSection>

          <EditorSection :title="t('tips.fieldSafetyWarnings')" icon="mdi:shield-alert-outline">
            <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ t('tips.editorSafetyHint') }}</p>

            <SafetyWarningsInput v-model="safetyWarnings" :error-message="errors.safetyWarnings"/>
          </EditorSection>

        </div>

        <div class="editor-sidebar">
          <TipOverviewCard
              :budget-impact-options="budgetImpactOptions"
              :time-required-options="timeRequiredOptions"
              :tip-tags="tipTags"
              :values="{title, content, tagIds, skillLevel, timeRequired, budgetImpact, requiredMaterials, safetyWarnings}"
          />

          <EditorSection :title="t('tips.editorPublication')" icon="mdi:publish">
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

            <!-- From lg the actions live here; below that the sticky bar takes over. -->
            <div :aria-label="t('tips.editorActions')" class="mt-4 flex flex-wrap items-center gap-2 max-lg:hidden [&_.v-btn:not(.v-btn--icon)]:flex-auto" role="group">
              <slot name="cancel"/>
              <slot name="actions"/>
            </div>

            <div v-if="$slots.danger" class="mt-6 border-t border-dashed border-line-strong pt-6 [&_.v-btn]:w-full">
              <slot name="danger"/>
            </div>
          </EditorSection>
        </div>
      </div>
    </v-form>

    <!-- Phones and tablets: sticks to the bottom of the screen so Save draft and Publish stay reachable. From lg the Publication card takes over. -->
    <div :aria-label="t('tips.editorActions')" class="editor-action-bar" role="group">
      <slot name="cancel"/>
      <v-spacer/>
      <slot name="actions"/>
    </div>
  </div>
</template>
