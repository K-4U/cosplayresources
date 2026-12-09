<script lang="ts" setup>
import {computed, nextTick, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import ActionRow from '@/components/actions/ActionRow.vue'
import KeyBadges from '@/components/actions/KeyBadges.vue'
import {parseBinding} from '@/composables/actionKeys'
import {searchActions} from '@/composables/actionSearch'
import type {ActionGroup, ResolvedAction} from '@/composables/useActionRegistry'
import {searchLocation} from '@/composables/useSiteSearch'
import {useAuth} from '@/modules/users/composables/useAuth'
import {limitsFor} from '@/utils/search'

/** The search field and the grouped, filtered list of actions. Arrow keys move, Enter runs, the dialog closes on Escape. */
const props = defineProps<{
  actions: ResolvedAction[]
}>()

const emit = defineEmits<{
  run: [action: ResolvedAction]
}>()

const {t, te} = useI18n()
const router = useRouter()
const {user} = useAuth()

const GROUPS: ActionGroup[] = ['page', 'go', 'app']
const SHORTCUTS_KEY = [parseBinding('?')]

const query = ref('')
const activeIndex = ref(0)

const searchable = computed(() => props.actions.map((action) => ({
  action,
  label: t(action.labelKey, action.labelParams ?? {}),
  keywords: action.keywordsKey && te(action.keywordsKey) ? t(action.keywordsKey) : undefined,
})))

// An action that exists once per item (a comment) stays out of the list until something is typed.
const listed = computed(() => (query.value.trim() ? searchable.value : searchable.value.filter((item) => !item.action.searchOnly)))

const sections = computed(() => GROUPS
  .map((group) => ({group, items: searchActions(listed.value.filter((item) => item.action.group === group), query.value)}))
  .filter((section) => section.items.length > 0))

/**
 * While nothing is typed, an action with a `parentId` that sits right under its parent (or a sibling) is drawn inset with a
 * tree line: `first` hangs off the parent, `middle` continues the line, `last` ends it. A search lists every match flat.
 */
type Inset = 'first' | 'middle' | 'last' | 'only'
function insetOf(items: {action: ResolvedAction}[], index: number): Inset | undefined {
  if (query.value.trim()) return undefined
  const {parentId} = items[index]!.action
  if (!parentId) return undefined
  const before = items[index - 1]?.action
  if (!before || (before.id !== parentId && before.parentId !== parentId)) return undefined
  const first = before.id === parentId
  const last = items[index + 1]?.action.parentId !== parentId
  if (first && last) return 'only'
  return first ? 'first' : last ? 'last' : 'middle'
}

// The palette searches actions only, never content: once something is typed that is long enough to search, ONE extra entry
// hands the words over to the search page. Always last, so a matching action still wins Enter.
const searchEverywhere = computed(() => {
  const text = query.value.trim()
  if (text.length < limitsFor(!!user.value).minChars) return null
  const action: ResolvedAction = {
    id: 'app.searchEverywhere',
    group: 'app',
    labelKey: 'search.everywhere',
    labelParams: {query: text},
    icon: 'mdi:text-search',
    bindings: [],
    enabled: true,
    searchOnly: true,
    metricId: 'app.searchEverywhere',
    claimKeyWhenDisabled: false,
    run: () => router.push(searchLocation(text)),
  }
  return {action, label: t(action.labelKey, action.labelParams ?? {}), keywords: undefined}
})

const options = computed(() => [...sections.value.flatMap((section) => section.items), ...(searchEverywhere.value ? [searchEverywhere.value] : [])])
const optionId = (action: ResolvedAction) => `actions-option-${action.id}`
const activeId = computed(() => (options.value[activeIndex.value] ? optionId(options.value[activeIndex.value]!.action) : undefined))

// A new search starts at the best match; a list that shrinks never leaves the cursor past its end.
watch(query, () => {
  activeIndex.value = 0
})
watch(options, (list) => {
  if (activeIndex.value >= list.length) activeIndex.value = Math.max(0, list.length - 1)
})

async function move(step: number) {
  const count = options.value.length
  if (count === 0) return
  activeIndex.value = (activeIndex.value + step + count) % count
  await nextTick()
  if (activeId.value) document.getElementById(activeId.value)?.scrollIntoView({block: 'nearest'})
}

function run(action: ResolvedAction) {
  if (action.enabled) emit('run', action)
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'ArrowDown') void move(1)
  else if (event.key === 'ArrowUp') void move(-1)
  else if (event.key === 'Home') activeIndex.value = 0
  else if (event.key === 'End') activeIndex.value = Math.max(0, options.value.length - 1)
  else if (event.key === 'Enter') {
    const active = options.value[activeIndex.value]
    if (active) run(active.action)
  } else return
  event.preventDefault()
}
</script>

<template>
  <div @keydown="onKeydown">
    <div class="p-4 pb-2">
      <v-text-field
          v-model="query"
          :aria-activedescendant="activeId"
          :aria-label="t('actions.search.label')"
          :placeholder="t('actions.search.placeholder')"
          aria-autocomplete="list"
          aria-controls="actions-listbox"
          aria-expanded="true"
          autocomplete="off"
          autofocus
          hide-details
          prepend-inner-icon="mdi:magnify"
          role="combobox"
          variant="outlined"
      />
    </div>

    <div class="max-h-[min(60vh,28rem)] overflow-y-auto px-2 pb-2">
      <ul id="actions-listbox" :aria-label="t('actions.title')" class="m-0 list-none p-0" role="listbox">
        <li v-for="section in sections" :key="section.group" role="presentation">
          <div :id="`actions-group-${section.group}`" class="px-3 pt-3 pb-1 text-xs font-bold tracking-wider text-medium-emphasis uppercase">
            {{ t(`actions.groups.${section.group}`) }}
          </div>
          <ul :aria-labelledby="`actions-group-${section.group}`" class="m-0 list-none p-0" role="group">
            <ActionRow
                v-for="(item, index) in section.items"
                :key="item.action.id"
                :action="item.action"
                :active="options[activeIndex]?.action.id === item.action.id"
                :inset="insetOf(section.items, index)"
                :label="item.label"
                :option-id="optionId(item.action)"
                @hover="activeIndex = options.indexOf(item)"
                @run="run(item.action)"
            />
          </ul>
        </li>
      </ul>
      <ul v-if="searchEverywhere" :aria-label="t('search.action')" class="m-0 list-none p-0 pt-2" role="group">
        <ActionRow
            :action="searchEverywhere.action"
            :active="options[activeIndex]?.action.id === searchEverywhere.action.id"
            :label="searchEverywhere.label"
            :option-id="optionId(searchEverywhere.action)"
            @hover="activeIndex = options.indexOf(searchEverywhere)"
            @run="run(searchEverywhere.action)"
        />
      </ul>
      <p v-if="options.length === 0" class="m-0 px-3 py-6 text-center text-sm text-medium-emphasis" role="status">
        {{ t('actions.noResults', {query: query.trim()}) }}
      </p>
    </div>

    <div class="flex items-center gap-4 border-t border-line bg-on-surface/[0.02] px-4 py-2 text-xs text-medium-emphasis">
      <span>{{ t('actions.footer.label') }}</span>
      <span class="ml-auto inline-flex items-center gap-1.5">{{ t('actions.footer.shortcuts') }}
        <KeyBadges :bindings="SHORTCUTS_KEY"/>
      </span>
    </div>
  </div>
</template>
