<script lang="ts" setup>
import {computed, nextTick, ref, useTemplateRef, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useDisplay} from 'vuetify'
import type {Schema} from '@amplify/data/resource'
import {useCreateTag} from '@/composables/useCreateTag'
import {useTagUsage} from '@/composables/useTagUsage'
import {sameTagName} from '@/utils/tagRules'
import {groupTipTags, sortTipTagCategories, type TipTagName} from '../utils/tipTags'
import TipTagOption from './TipTagOption.vue'

/**
 * Tags of a tip, picked by NAME. A name that several categories have ("Foam" of Armor and of Props) gets the categories the
 * tip already has; when none of those fit, the author chooses. A new name gets one category.
 */
const props = defineProps<{
  categories: Schema['TipTagCategory']['type'][]
  hint?: string
  label: string
  error?: string
}>()

const tagIds = defineModel<string[]>({required: true})
const tags = defineModel<Schema['TipTag']['type'][]>('tags', {required: true})
/** Picked names without a category: the tip does not have these tags yet. */
const unanswered = defineModel<string[]>('unanswered', {required: true})

const {t} = useI18n()
const {smAndUp} = useDisplay()
const {usage} = useTagUsage('Tip')
const {createTag} = useCreateTag('TipTag', tags, tagIds)

const query = ref('')
const showAll = ref(false)
/** A name nobody has used, waiting for its category. */
const newName = ref('')
/** Names whose last category the author took away: not filled in again by itself. */
const cleared = new Set<string>()
const announcement = ref('')

const usageOf = (name: TipTagName) => name.tags.reduce((sum, tag) => sum + (usage.value[tag.id] ?? 0), 0)
/** Most used first. */
const names = computed(() => groupTipTags(tags.value, props.categories).sort((a, b) => usageOf(b) - usageOf(a)))

const isPicked = (name: TipTagName) => unanswered.value.includes(name.name) || name.tags.some(tag => tagIds.value.includes(tag.id))
const chosenOf = (name: TipTagName, ids = tagIds.value) => name.tags.filter(tag => ids.includes(tag.id)).map(tag => tag.id)
const scopesOf = (name: TipTagName) => name.tags.map(({id, category}) => ({id, name: category?.name ?? t('tips.filter.uncategorized'), color: category?.color}))

const search = computed(() => query.value.trim())
const shown = computed(() => {
  if (search.value) return names.value.filter(name => name.key.includes(search.value.toLowerCase()))
  const limit = smAndUp.value ? 12 : 8
  return showAll.value ? names.value : names.value.filter((name, index) => index < limit || isPicked(name))
})
const hiddenCount = computed(() => search.value ? 0 : names.value.length - shown.value.length)
const canAdd = computed(() => search.value !== '' && !names.value.some(name => sameTagName(name.name, search.value)))
/** Without the category that has this very name: a tag is never called the same as its category. */
const newNameScopes = computed(() => sortTipTagCategories(props.categories).filter(category => !sameTagName(category.name, newName.value)))

/** Writes the tags, and gives every name that still waits the categories the tip has by now. */
function commit(ids: string[], waiting: string[]) {
  const known = new Set(tags.value.filter(tag => ids.includes(tag.id)).map(tag => tag.categoryId))
  const filled = names.value
      .filter(name => waiting.includes(name.name) && !cleared.has(name.name))
      .map(name => ({name, tags: name.tags.filter(({category}) => category && known.has(category.id))}))
      .filter(match => match.tags.length)
  tagIds.value = [...ids, ...filled.flatMap(match => match.tags.map(tag => tag.id))]
  unanswered.value = waiting.filter(name => !filled.some(match => match.name.name === name))
  announcement.value = filled
      .map(match => t('tips.tagPicker.added', {name: match.name.name, categories: match.tags.map(tag => tag.category!.name).join(', ')}))
      .join(' ')
}

const withoutName = (name: TipTagName) => tagIds.value.filter(id => !name.tags.some(tag => tag.id === id))

function toggle(name: TipTagName) {
  cleared.delete(name.name)
  const waiting = unanswered.value.filter(other => other !== name.name)
  if (isPicked(name)) {
    commit(withoutName(name), waiting)
  } else if (name.tags.length === 1) {
    commit([...tagIds.value, name.tags[0]!.id], waiting)
  } else {
    commit(tagIds.value, [...waiting, name.name])
    if (!announcement.value) announcement.value = t('tips.tagPicker.unanswered', {names: name.name})
  }
  void keepFocus(name.key)
}

function choose(name: TipTagName, tagId: string) {
  const chosen = chosenOf(name)
  const next = chosen.includes(tagId) ? chosen.filter(id => id !== tagId) : [...chosen, tagId]
  const waiting = unanswered.value.filter(other => other !== name.name)
  if (!next.length) cleared.add(name.name)
  commit([...withoutName(name), ...next], next.length ? waiting : [...waiting, name.name])
}

const root = useTemplateRef<HTMLElement>('root')
const optionElement = (key: string) => [...root.value?.querySelectorAll<HTMLElement>('[data-option]') ?? []].find(element => element.dataset.option === key)

/** Folding and unfolding replaces the button that had the focus. */
async function keepFocus(key: string) {
  await nextTick()
  if (document.activeElement === document.body) optionElement(key)?.querySelector<HTMLElement>('[data-name]')?.focus()
}

// A refused Publish or Next goes to the first name without a category.
watch(() => props.error, async error => {
  const first = names.value.find(name => unanswered.value.includes(name.name))
  if (!error || !first) return
  query.value = ''
  await nextTick()
  optionElement(first.key)?.querySelector<HTMLElement>('[data-scope]')?.focus()
})

// Enter picks the exact or only match, and adds a new name only when nothing at all matches, so a half-typed word never creates one.
function onEnter() {
  const match = names.value.find(name => sameTagName(name.name, search.value)) ?? (shown.value.length === 1 ? shown.value[0] : undefined)
  if (search.value && match) {
    query.value = ''
    if (!isPicked(match)) toggle(match)
  } else if (canAdd.value && !shown.value.length) {
    void askCategory()
  }
}

async function askCategory() {
  newName.value = search.value
  query.value = ''
  await nextTick()
  optionElement('')?.querySelector<HTMLElement>('[data-scope]')?.focus()
}

async function createIn(categoryId: string) {
  const name = newName.value
  newName.value = ''
  await createTag(name, categoryId)
  await nextTick()
  commit(tagIds.value, unanswered.value)
  void keepFocus(name.toLowerCase())
}
</script>

<template>
  <div ref="root">
    <p v-if="hint" class="m-0 mb-2 text-sm text-medium-emphasis">{{ hint }}</p>

    <v-text-field
        v-model="query"
        :aria-label="t('common.picker.search')"
        :placeholder="t('common.picker.search')"
        hide-details
        prepend-inner-icon="mdi:magnify"
        variant="outlined"
        @keydown.enter.prevent="onEnter"
    />

    <!-- The other names slide to their new place when one unfolds. -->
    <TransitionGroup :aria-label="label" class="mt-3 flex flex-wrap items-center gap-2" name="tags" role="group" tag="div">
      <TipTagOption
          v-if="newName"
          key="new"
          :chosen="[]"
          :name="newName"
          :question="t('tips.tagPicker.newCategory', {name: newName})"
          :scopes="newNameScopes"
          data-option=""
          picked
          unfolded
          @choose="createIn"
          @toggle="newName = ''"
      />
      <TipTagOption
          v-for="name in shown"
          :key="name.key"
          :chosen="chosenOf(name)"
          :data-option="name.key"
          :error="!!error && unanswered.includes(name.name)"
          :name="name.name"
          :picked="isPicked(name)"
          :question="t('tips.tagPicker.question', {name: name.name})"
          :scopes="scopesOf(name)"
          @choose="choose(name, $event)"
          @toggle="toggle(name)"
      />
      <v-chip v-if="hiddenCount" key="more" size="small" tag="button" type="button" variant="tonal" @click="showAll = true">
        <span aria-hidden="true">+{{ hiddenCount }}</span>
        <span class="sr-only">{{ t('tips.tagPicker.more', hiddenCount) }}</span>
      </v-chip>
      <v-chip v-if="canAdd" key="add" size="small" prepend-icon="mdi:plus" tag="button" type="button" variant="tonal" @click="askCategory">
        {{ t('common.picker.add', {name: search}) }}
      </v-chip>
    </TransitionGroup>

    <p class="sr-only" role="status">{{ announcement }}</p>
    <p v-if="error" class="m-0 mt-2 text-xs text-error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.tags-move {
  transition: transform 200ms ease-out;
}
</style>
