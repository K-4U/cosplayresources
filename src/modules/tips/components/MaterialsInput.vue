<script lang="ts" setup>
import {computed, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useMaterialNames} from '../composables/useMaterialNames'
import TagPicker from '@/components/ui/TagPicker.vue'

const materials = defineModel<string[]>({default: () => []})
const {t} = useI18n()
const {names, usage, load, resolveCanonical, register} = useMaterialNames()

/** Materials are free text, so a name is its own id. */
const options = computed(() => names.value.map(name => ({id: name, name})))

const selectedMaterials = ref<string[]>([])
const materialNamesLoaded = ref(false)

function areSameMaterials(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

function sanitizeMaterials(values: readonly unknown[]) {
  const seen = new Set<string>()
  const sanitized: string[] = []

  for (const value of values) {
    if (typeof value !== 'string') continue

    const trimmed = value.trim()
    if (!trimmed) continue

    const lower = trimmed.toLocaleLowerCase()
    if (seen.has(lower)) continue

    seen.add(lower)
    sanitized.push(trimmed)
  }

  return sanitized
}

function normalizeMaterials(values: readonly unknown[]) {
  const seen = new Set<string>()
  const knownMaterials = new Set(names.value.map(name => name.toLocaleLowerCase()))
  const normalized: string[] = []
  const newMaterials: string[] = []

  for (const value of values) {
    if (typeof value !== 'string') continue

    const trimmed = value.trim()
    if (!trimmed) continue

    const canonical = resolveCanonical(trimmed)
    const lower = canonical.toLocaleLowerCase()
    if (seen.has(lower)) continue

    seen.add(lower)
    normalized.push(canonical)

    if (!knownMaterials.has(lower)) {
      knownMaterials.add(lower)
      newMaterials.push(canonical)
    }
  }

  for (const material of newMaterials) {
    register(material)
  }

  return normalized
}

function syncMaterials(values: readonly unknown[]) {
  const nextMaterials = materialNamesLoaded.value
    ? normalizeMaterials(values)
    : sanitizeMaterials(values)

  if (!areSameMaterials(selectedMaterials.value, nextMaterials)) {
    selectedMaterials.value = nextMaterials
  }

  if (!areSameMaterials(materials.value, nextMaterials)) {
    materials.value = [...nextMaterials]
  }
}

watch(materials, newValue => {
  syncMaterials(newValue)
}, {deep: true, immediate: true})

onMounted(async () => {
  await load()
  materialNamesLoaded.value = true
  syncMaterials(selectedMaterials.value)
})
</script>

<template>
  <TagPicker
      :hint="t('tips.field.materials.hint')"
      :label="t('tips.field.materials.label')"
      :model-value="selectedMaterials"
      :options="options"
      :usage="usage"
      @create="syncMaterials([...selectedMaterials, $event])"
      @update:model-value="syncMaterials"
  />
</template>
