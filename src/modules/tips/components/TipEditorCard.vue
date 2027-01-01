<script lang="ts" setup>
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import type {SaveAction, TipEditorErrors} from '../composables/useTipEditor'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'
import MarkdownEditor from '@/components/ui/MarkdownEditor.vue'
import type {UnpublishOptions} from '@/drafts/DraftEntity'
import DraftPublicationPanel from '@/drafts/components/DraftPublicationPanel.vue'
import DraftStatusLine from '@/drafts/components/DraftStatusLine.vue'
import type {DraftSession} from '@/drafts/useDraftSession'
import MaterialsInput from './MaterialsInput.vue'
import SafetyWarningsInput from './SafetyWarningsInput.vue'
import SkillLevelInput from './SkillLevelInput.vue'
import EditorSection from '@/components/ui/EditorSection.vue'
import TipOverviewCard from './TipOverviewCard.vue'
import TipTagPicker from './TipTagPicker.vue'

type TipTagRecord = Schema['TipTag']['type']

interface ExtendedOption {
  title: string
  value: string
  iconText?: string
  color?: string
  iconCount?: number
}

const {t} = useI18n()

const props = defineProps<{
  cardTitle: string
  session: DraftSession
  actionLoading: SaveAction
  errors: TipEditorErrors
  tipTagCategories: Schema['TipTagCategory']['type'][]
  timeRequiredOptions: ExtendedOption[]
  budgetImpactOptions: ExtendedOption[]
  onImageUpload: (file: File) => Promise<string>
  /** Unpublishing asks WHY (a moderator taking somebody else's tip offline): the reasons to pick from. The owner passes none. */
  unpublishReasons?: readonly string[]
}>()

const title = defineModel<string>('title', {default: ''})
const content = defineModel<string>('content', {default: ''})
const tipTags = defineModel<TipTagRecord[]>('tipTags', {required: true})
const tagIds = defineModel<string[]>('tagIds', {default: () => []})
const unansweredTags = defineModel<string[]>('unansweredTags', {default: () => []})
const skillLevel = defineModel<number | null>('skillLevel', {default: null})
const timeRequired = defineModel<string | null>('timeRequired', {default: null})
const budgetImpact = defineModel<string | null>('budgetImpact', {default: null})
const requiredMaterials = defineModel<string[]>('requiredMaterials', {default: () => []})
const safetyWarnings = defineModel<string[]>('safetyWarnings', {default: () => []})

const wordCount = computed(() => content.value.trim() ? content.value.trim().split(/\s+/).length : 0)
const hasErrors = computed(() => Object.keys(props.errors).length > 0)

/** The words for one unpublish reason (the moderator's pick, shown to the author in a banner). */
const unpublishReasonKey = (reason: string) => `tips.feedback.unpublishReasons.${reason}`

const emit = defineEmits<{
  unpublish: [options?: UnpublishOptions]
  discard: []
}>()
</script>

<template>
  <div>
    <header class="mb-6 flex flex-wrap items-start justify-between gap-3">
      <h1 class="m-0 text-3xl leading-tight font-bold break-words md:text-4xl">{{ cardTitle }}</h1>
      <DraftStatusLine :session="session"/>
    </header>

    <!-- The tip on the left, in task order; from lg a sticky sidebar on the right with the overview and the publication card. -->
    <v-form>
      <div class="editor-layout">
        <div class="editor-main">
          <EditorSection :title="t('tips.editor.basics')" icon="mdi:lightbulb-on-outline" tape-seed="tip-edit-basics">
            <v-text-field
                v-model="title"
                :error-messages="errors.title"
                :label="t('tips.field.problem.label')"
                hide-details="auto"
                variant="outlined"
            />
            <p class="m-0 mt-2 flex items-center gap-1.5 text-xs text-medium-emphasis">
              <v-icon color="info" size="15">mdi:information-outline</v-icon>
              {{ t('tips.field.problem.hint') }}
            </p>

            <h3 class="mt-6 mb-1 text-base font-semibold">{{ t('tips.field.tags') }}</h3>
            <TipTagPicker
                v-model="tagIds"
                v-model:unanswered="unansweredTags"
                :error="errors.tagIds"
                :hint="t('tips.wizard.step2Hint')"
                :label="t('tips.field.tags')"
                :categories="tipTagCategories"
                v-model:tags="tipTags"
            />
          </EditorSection>

          <EditorSection :title="t('tips.field.content')" icon="mdi:text-box-edit-outline">
            <MarkdownEditor
                v-model="content"
                :allow-images="true"
                :aria-label="t('tips.field.content')"
                :disabled="actionLoading !== null"
                :on-image-upload="onImageUpload"
                :placeholder="t('tips.field.content')"
            />
            <p v-if="errors.content" class="m-0 mt-2 text-sm text-error" role="alert">{{ errors.content }}</p>
            <p class="m-0 mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-medium-emphasis">
              <span>{{ t('tips.wordCount', wordCount) }}</span>
            </p>
          </EditorSection>

          <EditorSection :title="t('tips.field.materials.label')" icon="mdi:puzzle-outline">
            <MaterialsInput v-model="requiredMaterials"/>
          </EditorSection>

          <EditorSection :title="t('tips.editor.classification')" icon="mdi:gauge">
            <div class="mb-4">
              <SkillLevelInput v-model="skillLevel" :error-message="errors.skillLevel"/>
            </div>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <BottomSheetSelect
                  :items="timeRequiredOptions"
                  :label="t('tips.field.timeRequired')"
                  :model-value="timeRequired"
                  clearable
                  hide-details
                  prepend-inner-icon="mdi:clock-outline"
                  variant="outlined"
                  @update:model-value="timeRequired = $event"
              />

              <BottomSheetSelect
                  :items="budgetImpactOptions"
                  :label="t('tips.field.budgetImpact')"
                  :model-value="budgetImpact"
                  clearable
                  hide-details
                  prepend-inner-icon="mdi:currency-eur"
                  variant="outlined"
                  @update:model-value="budgetImpact = $event"
              />
            </div>
          </EditorSection>

          <EditorSection :title="t('tips.field.safetyWarnings')" icon="mdi:shield-alert-outline">
            <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ t('tips.editor.safetyHint') }}</p>

            <SafetyWarningsInput v-model="safetyWarnings" :error-message="errors.safetyWarnings"/>
          </EditorSection>

        </div>

        <div class="editor-sidebar">
          <TipOverviewCard
              :budget-impact-options="budgetImpactOptions"
              :time-required-options="timeRequiredOptions"
              :tip-tags="tipTags"
              :tip-tag-categories="tipTagCategories"
              :values="{title, content, tagIds, skillLevel, timeRequired, budgetImpact, requiredMaterials, safetyWarnings}"
          />

          <EditorSection :title="t('tips.editor.publication')" icon="mdi:publish">
            <DraftPublicationPanel
                :session="session"
                :unpublish-reason-key="unpublishReasonKey"
                :unpublish-reasons="unpublishReasons"
                allow-delete-draft
                @discard="emit('discard')"
                @unpublish="emit('unpublish', $event)"
            />

            <p v-if="hasErrors" class="m-0 mt-3 text-xs text-error" role="alert">{{ t('tips.publish.needs') }}</p>

            <!-- From lg the actions live here; below that the sticky bar takes over. -->
            <div :aria-label="t('tips.editor.actions')" class="mt-4 flex flex-col gap-2 max-lg:hidden [&_.v-btn]:w-full" role="group">
              <slot name="actions"/>
            </div>
          </EditorSection>
        </div>
      </div>
    </v-form>

    <!-- Phones and tablets: sticks to the bottom of the screen so Save draft and Publish stay reachable. From lg the Publication card takes over. -->
    <div :aria-label="t('tips.editor.actions')" class="editor-action-bar" role="group">
      <v-spacer/>
      <slot name="actions"/>
    </div>
  </div>
</template>
