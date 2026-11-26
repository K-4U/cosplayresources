<script lang="ts" setup>
import {computed, nextTick, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import SafetyWarningsInput from './SafetyWarningsInput.vue'
import MaterialsInput from './MaterialsInput.vue'
import SelectableOptionCard from '../../../components/ui/SelectableOptionCard.vue'
import TagSelector from '../../../components/ui/TagSelector.vue'
import type {Schema} from '@amplify/data/resource'

type TipTagRecord = Schema['TipTag']['type']

export interface WizardData {
  title: string
  tagIds: string[]
  skillLevel: number | null
  timeRequired: string | null
  budgetImpact: string | null
  safetyWarnings: string[]
  requiredMaterials: string[]
}

const props = defineProps<{
  tipTags: TipTagRecord[]
  timeRequiredOptions: { title: string; value: string; iconCount?: number }[]
  budgetImpactOptions: { title: string; value: string; iconText?: string; iconColor?: string }[]
}>()

const emit = defineEmits<{
  complete: [data: WizardData]
  skip: [partial: WizardData]
}>()

const {t} = useI18n()

const TOTAL_STEPS = 8
const step = ref(1)

const title = ref('')
const tagIds = ref<string[]>([])
const skillLevel = ref<number | null>(null)
const timeRequired = ref<string | null>(null)
const budgetImpact = ref<string | null>(null)
const safetyWarnings = ref<string[]>([])
const requiredMaterials = ref<string[]>([])
const titleField = ref<{ focus?: () => void } | null>(null)

const stepIcons = [
  'mdi:text',
  'mdi:tag-multiple',
  'mdi:star-outline',
  'mdi:clock-outline',
  'mdi:currency-eur',
  'mdi:shield-alert-outline',
  'mdi:puzzle-outline',
  'mdi:check-circle-outline',
]

const canProceed = computed(() => {
  switch (step.value) {
    case 1:
      return title.value.trim().length > 0
    case 2:
      return tagIds.value.length > 0
    case 3:
      return skillLevel.value !== null
    case 4:
      return timeRequired.value !== null
    case 5:
      return budgetImpact.value !== null
    default:
      return true
  }
})

const skillLevelLabel = computed(() => {
  if (skillLevel.value === null) return ''
  const map: Record<number, string> = {
    1: t('tips.skillLevel1'),
    2: t('tips.skillLevel2'),
    3: t('tips.skillLevel3'),
    4: t('tips.skillLevel4'),
    5: t('tips.skillLevel5'),
  }
  return map[skillLevel.value] ?? ''
})

watch(step, async (value) => {
  if (value !== 1) return
  await nextTick()
  titleField.value?.focus?.()
}, {immediate: true})

function collectData(): WizardData {
  return {
    title: title.value.trim(),
    tagIds: tagIds.value,
    skillLevel: skillLevel.value,
    timeRequired: timeRequired.value,
    budgetImpact: budgetImpact.value,
    safetyWarnings: safetyWarnings.value,
    requiredMaterials: requiredMaterials.value,
  }
}

function next() {
  if (step.value < TOTAL_STEPS) {
    step.value++
  } else {
    emit('complete', collectData())
  }
}

function prev() {
  if (step.value > 1) step.value--
}

function skipCurrentStep() {
  if (step.value === 6) {
    safetyWarnings.value = []
  }
  step.value++
}

function skipWizard() {
  emit('skip', collectData())
}

function handleTitleEnter() {
  if (canProceed.value) next()
}

function summaryTagNames(): string {
  if (!tagIds.value.length) return t('tips.wizard.noneSpecified')
  return tagIds.value
      .map(id => props.tipTags.find(tag => tag.id === id)?.name ?? id)
      .join(', ')
}

function summaryOption(value: string | null, options: { title: string; value: string }[]): string {
  if (!value) return t('tips.wizard.noneSpecified')
  return options.find(o => o.value === value)?.title ?? value
}

defineExpose({collectData})
</script>

<template>
  <v-stepper v-model="step" class="relative rounded-[2px] border border-line bg-surface" elevation="0">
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
        <p class="text-[22px] leading-7 font-heading font-bold mb-6">{{ t('tips.wizard.step1Question') }}</p>
        <v-text-field
            ref="titleField"
            v-model="title"
            :label="t('tips.fieldTitle')"
            hide-details="auto"
            variant="outlined"
            @keydown.enter.prevent="handleTitleEnter"
        />
      </v-stepper-window-item>

      <!-- Step 2: Tags -->
      <v-stepper-window-item :value="2" class="p-4 md:p-6">
        <p class="text-[22px] leading-7 font-heading font-bold mb-6">{{ t('tips.wizard.step2Question') }}</p>
        <TagSelector
            v-model="tagIds"
            :label="t('tips.fieldTags')"
            :tags="tipTags as any"
            hide-details="auto"
        />
      </v-stepper-window-item>

      <!-- Step 3: Skill Level -->
      <v-stepper-window-item :value="3" class="p-4 md:p-6">
        <p class="text-[22px] leading-7 font-heading font-bold mb-6">{{ t('tips.wizard.step3Question') }}</p>
        <div class="flex flex-col items-center gap-3 py-4">
          <v-rating
              :empty-icon="'mdi:star-outline'"
              :full-icon="'mdi:star'"
              :model-value="skillLevel ?? undefined"
              color="amber"
              hover
              size="48"
              @update:model-value="skillLevel = Number($event)"
          />
          <span v-if="skillLevel" class="text-base font-medium text-medium-emphasis">
            {{ skillLevelLabel }}
          </span>
          <span v-else class="text-sm text-disabled">
            {{ t('tips.fieldSkillLevelHint') }}
          </span>
        </div>
      </v-stepper-window-item>

      <!-- Step 4: Time Required -->
      <v-stepper-window-item :value="4" class="p-4 md:p-6">
        <p class="text-[22px] leading-7 font-heading font-bold mb-6">{{ t('tips.wizard.step4Question') }}</p>
        <v-row :aria-label="t('tips.wizard.step4Question')" role="radiogroup">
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
        <p class="text-[22px] leading-7 font-heading font-bold mb-6">{{ t('tips.wizard.step5Question') }}</p>
        <v-row :aria-label="t('tips.wizard.step5Question')" role="radiogroup">
          <v-col v-for="opt in budgetImpactOptions" :key="opt.value" cols="12" sm="6">
            <SelectableOptionCard
                :icon="'mdi:currency-eur'"
                :icon-color="opt.iconColor"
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
        <p class="text-[22px] leading-7 font-heading font-bold mb-6">{{ t('tips.wizard.step6Question') }}</p>
        <SafetyWarningsInput v-model="safetyWarnings"/>
      </v-stepper-window-item>

      <!-- Step 7: Required Materials -->
      <v-stepper-window-item :value="7" class="p-4 md:p-6">
        <p class="text-[22px] leading-7 font-heading font-bold mb-6">{{ t('tips.wizard.step7Question') }}</p>
        <MaterialsInput v-model="requiredMaterials"/>
      </v-stepper-window-item>

      <!-- Step 8: Summary -->
      <v-stepper-window-item :value="8" class="p-4 md:p-6">
        <p class="text-[22px] leading-7 font-heading font-bold mb-2">{{ t('tips.wizard.step8Title') }}</p>
        <p class="text-sm text-medium-emphasis mb-4">{{ t('tips.wizard.step8Subtitle') }}</p>
        <v-list class="bg-transparent p-0" density="compact">
          <v-list-item
              v-for="row in [
                {icon: 'mdi:text-box-outline',        label: t('tips.wizard.summaryTitle'),        value: title || t('tips.wizard.noneSpecified')},
                {icon: 'mdi:tag-multiple-outline',    label: t('tips.wizard.summaryTags'),         value: summaryTagNames()},
                {icon: 'mdi:star-outline',            label: t('tips.wizard.summarySkillLevel'),   value: skillLevelLabel || t('tips.wizard.noneSpecified')},
                {icon: 'mdi:clock-outline',           label: t('tips.wizard.summaryTimeRequired'), value: summaryOption(timeRequired, timeRequiredOptions)},
                {icon: 'mdi:currency-eur',            label: t('tips.wizard.summaryBudget'),       value: summaryOption(budgetImpact, budgetImpactOptions)},
                {icon: 'mdi:shield-alert-outline',    label: t('tips.wizard.summarySafety'),       value: safetyWarnings.length ? String(safetyWarnings.length) + ' ' + t('tips.wizard.summarySelected') : t('tips.wizard.noneSpecified')},
                {icon: 'mdi:puzzle-outline',          label: t('tips.wizard.summaryMaterials'),    value: requiredMaterials.length ? requiredMaterials.join(', ') : t('tips.wizard.noneSpecified')},
              ]"
              :key="row.label"
              class="px-0"
          >
            <template #prepend>
              <v-icon :icon="row.icon" class="mr-3" color="primary" size="18"/>
              <span class="text-xs text-medium-emphasis mr-4" style="min-width:90px;">{{ row.label }}</span>
            </template>
            <v-list-item-title class="text-sm">{{ row.value }}</v-list-item-title>
          </v-list-item>
        </v-list>
      </v-stepper-window-item>

    </v-stepper-window>

    <v-stepper-actions>
      <template #prev>
        <v-btn
            v-if="step > 1"
            :disabled="false"
            :prepend-icon="'mdi:arrow-left'"
            class="normal-case"
            variant="text"
            @click="prev"
        >
          {{ t('common.back') }}
        </v-btn>
        <span v-else/>
      </template>
      <template #next>
        <v-btn
            v-if="step === 6"
            :disabled="false"
            class="mr-2"
            variant="outlined"
            @click="skipCurrentStep"
        >
          {{ t('tips.wizard.step6Skip') }}
        </v-btn>
        <v-btn
            v-if="step === 7"
            :disabled="false"
            class="mr-2"
            variant="outlined"
            @click="skipCurrentStep"
        >
          {{ t('tips.wizard.step7Skip') }}
        </v-btn>
        <v-btn
            :append-icon="step < TOTAL_STEPS ? 'mdi:arrow-right' : 'mdi:pencil'"
            :disabled="step === TOTAL_STEPS ? false : !canProceed"

            color="primary"
            @click="next"
        >
          {{ step === TOTAL_STEPS ? t('tips.wizard.startWriting') : t('common.next') }}
        </v-btn>
      </template>
    </v-stepper-actions>
  </v-stepper>
</template>
