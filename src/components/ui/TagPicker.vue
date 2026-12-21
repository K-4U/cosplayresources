<script lang="ts" setup>
import {computed, ref, useId} from 'vue'
import {useI18n} from 'vue-i18n'

const props = withDefaults(defineProps<{
  options: { id: string; name: string }[]
  /** How many times each option is used by id; the most used show first. */
  usage?: Record<string, number>
  hint?: string
  /** Names the chip group for screen readers. */
  label: string
  error?: string
  /** Chips shown while the search is empty: the most used options, plus whatever is already selected. */
  maxShown?: number
  /** Typing a name nobody has used offers to add it. Off for somebody who may only pick (a suggested edit). */
  creatable?: boolean
}>(), {usage: () => ({}), maxShown: 12, creatable: true})

const emit = defineEmits<{ create: [name: string] }>()

const selected = defineModel<string[]>({required: true})
const {t} = useI18n()
const hintId = useId()
const query = ref('')

const search = computed(() => query.value.trim().toLowerCase())
const ranked = computed(() => [...props.options].sort((a, b) => (props.usage[b.id] ?? 0) - (props.usage[a.id] ?? 0) || a.name.localeCompare(b.name)))
const shown = computed(() => search.value
    ? ranked.value.filter(option => option.name.toLowerCase().includes(search.value))
    : ranked.value.filter((option, index) => index < props.maxShown || selected.value.includes(option.id)))
const exact = computed(() => props.options.find(option => option.name.toLowerCase() === search.value))
const canAdd = computed(() => props.creatable && search.value !== '' && !exact.value)

function create() {
  emit('create', query.value.trim())
  query.value = ''
}

function toggle(id: string) {
  selected.value = selected.value.includes(id) ? selected.value.filter(item => item !== id) : [...selected.value, id]
  query.value = ''
}

/** The chip group only knows the chips on screen, so it leaves out what the search hides: keep those selected. */
function onGroupUpdate(visible: string[]) {
  const onScreen = new Set(shown.value.map(option => option.id))
  const kept = selected.value.filter(id => !onScreen.has(id) || visible.includes(id))
  selected.value = [...kept, ...visible.filter(id => !kept.includes(id))]
}

// Enter toggles the exact or only match, and adds a new option only when nothing at all matches, so a half-typed word never creates one.
function onEnter() {
  const match = exact.value ?? (shown.value.length === 1 ? shown.value[0] : undefined)
  if (match) return toggle(match.id)
  if (shown.value.length === 0 && props.creatable) create()
}
</script>

<template>
  <div>
    <div class="mb-4 flex items-start justify-between gap-3">
      <p v-if="hint" :id="hintId" class="m-0 text-sm text-medium-emphasis">{{ hint }}</p>
      <span aria-live="polite" class="ml-auto shrink-0 rounded-full border border-line-strong px-3 text-xs font-medium text-medium-emphasis">
        {{ t('common.picker.selected', {count: selected.length}) }}
      </span>
    </div>

    <v-text-field
        v-model="query"
        :aria-label="t('common.picker.search')"
        :placeholder="t('common.picker.search')"
        hide-details
        prepend-inner-icon="mdi:magnify"
        variant="outlined"
        @keydown.enter.prevent="onEnter"
    />

    <v-chip-group
        :model-value="selected"
        :aria-describedby="hint ? hintId : undefined"
        :aria-label="label"
        aria-multiselectable="true"
        class="mt-2"
        color="primary"
        column
        multiple
        role="listbox"
        @update:model-value="onGroupUpdate"
    >
      <v-chip
          v-for="option in shown"
          :key="option.id"
          :aria-selected="selected.includes(option.id)"
          :value="option.id"
          filter
          role="option"
          variant="tonal"
      >
        {{ option.name }}
      </v-chip>
    </v-chip-group>

    <v-chip v-if="canAdd" class="mt-1" prepend-icon="mdi:plus" variant="tonal" @click="create">
      {{ t('common.picker.add', {name: query.trim()}) }}
    </v-chip>

    <p v-if="error" class="m-0 mt-2 text-xs text-error" role="alert">{{ error }}</p>
  </div>
</template>
