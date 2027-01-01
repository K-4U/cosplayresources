<script lang="ts" setup>
import {computed, nextTick, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import SafetyWarningsInput from './SafetyWarningsInput.vue'
import MaterialsInput from './MaterialsInput.vue'
import SelectableOptionCard from '@/components/ui/SelectableOptionCard.vue'
import WashiTape from '@/components/ui/WashiTape.vue'
import TipWizardStepHeading from './TipWizardStepHeading.vue'
import TipTagPicker from './TipTagPicker.vue'
import TipWizardSummary from './TipWizardSummary.vue'
import type {Schema} from '@amplify/data/resource'
import {skillLevelIcon} from '../utils/skillLevel'
import {useTipWizardForm} from '../composables/useTipWizardForm'
import type {WizardData} from '../composables/useTipWizardForm'

const CHOICE_ERROR_ID = 'wizard-step-error'

type TipTagRecord = Schema['TipTag']['type']

defineProps<{
  tipTagCategories: Schema['TipTagCategory']['type'][]
  timeRequiredOptions: { title: string; value: string; iconCount?: number }[]
  budgetImpactOptions: { title: string; value: string; iconText?: string; color?: string }[]
}>()

const emit = defineEmits<{
  complete: [data: WizardData]
}>()

const tipTags = defineModel<TipTagRecord[]>('tipTags', {required: true})

const {t} = useI18n()

const step = ref(1)

const {
  title, tagIds, skillLevel, timeRequired, budgetImpact, safetyWarnings, requiredMaterials,
  stepError, validate, collectData,
} = useTipWizardForm(step)

const titleField = ref<{ focus?: () => void } | null>(null)
const root = ref<{ $el: HTMLElement } | null>(null)
const returnToSummary = ref(false)
/** Names picked in the tag picker that still need a category: Next waits for them. */
const unansweredTags = ref<string[]>([])
const tagsFlagged = ref(false)
const tagError = computed(() => tagsFlagged.value && unansweredTags.value.length
    ? t('tips.tagPicker.unanswered', {names: unansweredTags.value.join(', ')})
    : stepError.value)

const stepIcons = [
  'mdi:text',
  'mdi:tag-multiple',
  'mdi:gauge',
  'mdi:clock-outline',
  'mdi:currency-eur',
  'mdi:shield-alert-outline',
  'mdi:puzzle-outline',
  'mdi:check-circle-outline',
]
const TOTAL_STEPS = stepIcons.length

const isLastStep = computed(() => step.value === TOTAL_STEPS)

/** Steps 3-5 are choices between cards, not fields. */
const choiceError = computed(() => step.value >= 3 ? stepError.value : '')

const requirement = (n: number) => (n <= 5 ? 'required' : n <= 7 ? 'optional' : undefined)

/** Optional steps read as "skip" while nothing is filled in, so Next never looks like a near-duplicate of a skip button. */
const nextLabel = computed(() => {
  if (isLastStep.value) return t('tips.wizard.startWriting')
  if (returnToSummary.value) return t('tips.wizard.backToSummary')
  if (step.value === 6 && !safetyWarnings.value.length) return t('tips.wizard.step6Skip')
  if (step.value === 7 && !requiredMaterials.value.length) return t('tips.wizard.step7Skip')
  return t('common.next')
})

const nextIcon = computed(() => {
  if (isLastStep.value) return 'mdi:pencil'
  return returnToSummary.value ? undefined : 'mdi:arrow-right'
})

async function focusStep() {
  await nextTick()
  // Wait one frame so the incoming window item is mounted.
  await new Promise(resolve => requestAnimationFrame(resolve))
  if (step.value === 1) {
    titleField.value?.focus?.()
    return
  }
  root.value?.$el.querySelector<HTMLElement>('.v-window-item--active [data-step-heading]')?.focus()
}

async function focusFirstInvalid() {
  await nextTick()
  const active = root.value?.$el.querySelector<HTMLElement>('.v-window-item--active')
  const target = active?.querySelector<HTMLElement>('.v-input--error input, [aria-invalid="true"]')
      ?? active?.querySelector<HTMLElement>('[role="radio"]')
  target?.focus()
}

watch(step, (value) => {
  if (value === TOTAL_STEPS) returnToSummary.value = false
  void focusStep()
}, {immediate: true})

async function next() {
  tagsFlagged.value = false
  const {valid} = await validate()
  tagsFlagged.value = step.value === 2 && unansweredTags.value.length > 0
  if (!valid || tagsFlagged.value) {
    void focusFirstInvalid()
    return
  }
  if (isLastStep.value) {
    emit('complete', collectData())
  } else if (returnToSummary.value) {
    step.value = TOTAL_STEPS
  } else {
    step.value++
  }
}

function prev() {
  if (step.value > 1) step.value--
}

function editFromSummary(target: number) {
  returnToSummary.value = true
  step.value = target
}

defineExpose({collectData, isLastStep})
</script>

<template>
  <div class="relative">
    <WashiTape seed="tip-add-wizard"/>
    <v-stepper ref="root" v-model="step" class="relative paper overflow-visible! rounded-xl!" elevation="0">
      <v-stepper-header>
        <template v-for="(icon, idx) in stepIcons" :key="idx">
          <v-stepper-item
              :color="step >= idx + 1 ? 'primary' : undefined"
              :complete="step > idx + 1"
              :editable="false"
              :icon="icon"
              :value="idx + 1"
          />
          <v-divider v-if="idx < stepIcons.length - 1"/>
        </template>
      </v-stepper-header>

      <v-stepper-window>

        <!-- Step 1: Title -->
        <v-stepper-window-item :value="1" class="p-4 md:p-6">
          <TipWizardStepHeading :question="t('tips.wizard.step1Question')" :requirement="requirement(1)" :step="1" :total="TOTAL_STEPS"/>
          <v-text-field
              ref="titleField"
              v-model="title"
              :error-messages="stepError ? [stepError] : []"
              :hint="t('tips.wizard.step1Hint')"
              :label="t('tips.field.title')"
              hide-details="auto"
              persistent-hint
              variant="outlined"
              @keydown.enter.prevent="next"
          />
        </v-stepper-window-item>

        <!-- Step 2: Tags -->
        <v-stepper-window-item :value="2" class="p-4 md:p-6">
          <TipWizardStepHeading :question="t('tips.wizard.step2Question')" :requirement="requirement(2)" :step="2" :total="TOTAL_STEPS"/>
          <TipTagPicker
              v-model="tagIds"
              v-model:unanswered="unansweredTags"
              :error="tagError"
              :hint="t('tips.wizard.step2Hint')"
              :label="t('tips.field.tags')"
              :categories="tipTagCategories"
              v-model:tags="tipTags"
          />
        </v-stepper-window-item>

        <!-- Step 3: Skill Level -->
        <v-stepper-window-item :value="3" class="p-4 md:p-6">
          <TipWizardStepHeading :question="t('tips.wizard.step3Question')" :requirement="requirement(3)" :step="3" :total="TOTAL_STEPS"/>
          <v-row :aria-label="t('tips.wizard.step3Question')" :aria-describedby="choiceError ? CHOICE_ERROR_ID : undefined" role="radiogroup">
            <v-col v-for="level in 5" :key="level" cols="12" sm="6">
              <SelectableOptionCard
                  :icon="skillLevelIcon(level)"
                  :selected="skillLevel === level"
                  :subtitle="t(`tips.skill.level.desc${level}`)"
                  :title="t(`tips.skill.level${level}`)"
                  @select="skillLevel = level"
              />
            </v-col>
          </v-row>
        </v-stepper-window-item>

        <!-- Step 4: Time Required -->
        <v-stepper-window-item :value="4" class="p-4 md:p-6">
          <TipWizardStepHeading :question="t('tips.wizard.step4Question')" :requirement="requirement(4)" :step="4" :total="TOTAL_STEPS"/>
          <v-row :aria-label="t('tips.wizard.step4Question')" :aria-describedby="choiceError ? CHOICE_ERROR_ID : undefined" role="radiogroup">
            <v-col v-for="opt in timeRequiredOptions" :key="opt.value" cols="12">
              <SelectableOptionCard
                  :icon="'mdi:clock-outline'"
                  :icon-count="opt.iconCount"
                  :selected="timeRequired === opt.value"
                  :title="opt.title"
                  @select="timeRequired = opt.value"
              />
            </v-col>
          </v-row>
        </v-stepper-window-item>

        <!-- Step 5: Budget Impact -->
        <v-stepper-window-item :value="5" class="p-4 md:p-6">
          <TipWizardStepHeading :question="t('tips.wizard.step5Question')" :requirement="requirement(5)" :step="5" :total="TOTAL_STEPS"/>
          <v-row :aria-label="t('tips.wizard.step5Question')" :aria-describedby="choiceError ? CHOICE_ERROR_ID : undefined" role="radiogroup">
            <v-col v-for="opt in budgetImpactOptions" :key="opt.value" cols="12" sm="6">
              <SelectableOptionCard
                  :icon="'mdi:currency-eur'"
                  :color="opt.color"
                  :icon-text="opt.iconText"
                  :selected="budgetImpact === opt.value"
                  :title="opt.title"
                  @select="budgetImpact = opt.value"
              />
            </v-col>
          </v-row>
        </v-stepper-window-item>

        <!-- Step 6: Safety Warnings -->
        <v-stepper-window-item :value="6" class="p-4 md:p-6">
          <TipWizardStepHeading :question="t('tips.wizard.step6Question')" :requirement="requirement(6)" :step="6" :total="TOTAL_STEPS"/>
          <SafetyWarningsInput v-model="safetyWarnings" :error-message="stepError"/>
        </v-stepper-window-item>

        <!-- Step 7: Required Materials -->
        <v-stepper-window-item :value="7" class="p-4 md:p-6">
          <TipWizardStepHeading :question="t('tips.wizard.step7Question')" :requirement="requirement(7)" :step="7" :total="TOTAL_STEPS"/>
          <MaterialsInput v-model="requiredMaterials"/>
        </v-stepper-window-item>

        <!-- Step 8: Summary -->
        <v-stepper-window-item :value="8" class="p-4 md:p-6">
          <TipWizardStepHeading
              :description="t('tips.wizard.step8Subtitle')"
              :question="t('tips.wizard.step8Title')"
              :step="8"
              :total="TOTAL_STEPS"
          />
          <TipWizardSummary
              :budget-impact-options="budgetImpactOptions"
              :data="collectData()"
              :time-required-options="timeRequiredOptions"
              :tip-tags="tipTags"
              :tip-tag-categories="tipTagCategories"
              @edit="editFromSummary"
          />
        </v-stepper-window-item>

      </v-stepper-window>

      <!-- Steps 3-5 have no field to hang a message on, so it sits under the options and the radio group points at it. -->
      <p v-if="choiceError" :id="CHOICE_ERROR_ID" class="mx-4 mt-0 mb-4 text-sm text-error md:mx-6" role="alert">{{ choiceError }}</p>

      <!-- Wraps instead of clipping on narrow screens; sticks to the bottom so "Next" stays in view on tall steps. -->
      <div class="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-b-xl border-t border-dashed border-line-strong bg-card p-4 md:px-6">
        <v-btn
            v-if="step > 1"
            prepend-icon="mdi:arrow-left"
            class="normal-case"
            variant="text"
            @click="prev"
        >
          {{ t('common.back') }}
        </v-btn>
        <v-btn
            :append-icon="nextIcon"
            class="ml-auto"
            color="primary"
            @click="next"
        >
          {{ nextLabel }}
        </v-btn>
      </div>
    </v-stepper>
  </div>
</template>
