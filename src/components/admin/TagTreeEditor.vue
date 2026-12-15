<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'
import {slugify} from '@/utils/slugify'
import TagCategoryPanel from '@/components/admin/TagCategoryPanel.vue'
import BottomSheetMenu from '@/components/ui/BottomSheetMenu.vue'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'

interface TagRow {
  id: string
  name: string
  slug: string
  color?: string | null
  categoryId?: string | null
}

interface CategoryRow {
  id: string
  name: string
  slug: string
  sortOrder?: number | null
}

/**
 * Generic tags+categories treelist editor, shared by the Tip and Store admin pages.
 * Both model pairs (StoreTag/StoreTagCategory and TipTag/TipTagCategory) share an identical
 * shape (name/slug/color/categoryId for tags, name/slug/sortOrder for categories), so a single
 * component driven by the model name is used instead of duplicating the page twice.
 */
const props = defineProps<{
  tagModelName: 'StoreTag' | 'TipTag'
  categoryModelName: 'StoreTagCategory' | 'TipTagCategory'
}>()

const {t} = useI18n()
const client = useData()
const toast = useToastStore()

// Model access is dynamic (driven by props), so the generated Schema's per-model method
// signatures can't be statically narrowed here -- cast to keep the rest of the file readable.
const tagClient = computed(() => (client.models as any)[props.tagModelName])
const categoryClient = computed(() => (client.models as any)[props.categoryModelName])

const tags = ref<TagRow[]>([])
const categories = ref<CategoryRow[]>([])
const loading = ref(false)
const search = ref('')

function randomColor(): string {
  const hue = Math.floor(Math.random() * 360)
  return hslToHex(hue, 65, 55)
}

function hslToHex(h: number, s: number, l: number): string {
  s /= 100
  l /= 100
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('')
}

function sortCategories(items: CategoryRow[]) {
  return [...items].sort((a, b) => {
    const aHasOrder = a.sortOrder !== null && a.sortOrder !== undefined
    const bHasOrder = b.sortOrder !== null && b.sortOrder !== undefined

    if (aHasOrder && bHasOrder && a.sortOrder !== b.sortOrder) {
      return (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    }

    if (aHasOrder !== bHasOrder) {
      return aHasOrder ? -1 : 1
    }

    return (a.name ?? '').localeCompare(b.name ?? '')
  })
}

async function loadData() {
  loading.value = true
  try {
    const [tagsRes, categoriesRes] = await Promise.all([
      tagClient.value.list({filter: {deletedAt: {attributeExists: false}}}),
      categoryClient.value.list({filter: {deletedAt: {attributeExists: false}}}),
    ])
    tags.value = [...tagsRes.data].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
    categories.value = sortCategories(categoriesRes.data)
  } catch (err) {
    captureHandledError(err, { context: 'TagTreeEditor.loadTags' })
    console.error(`Fetch ${props.tagModelName}/${props.categoryModelName} error:`, err)
  } finally {
    loading.value = false
  }
}

function tagsForCategory(categoryId: string | null) {
  const matching = tags.value.filter(tag => (tag.categoryId ?? null) === categoryId)
  if (!search.value.trim()) return matching
  const needle = search.value.trim().toLowerCase()
  return matching.filter(tag => tag.name.toLowerCase().includes(needle))
}

const uncategorizedTags = computed(() => tagsForCategory(null))

// Categories with no tag matching the current search are hidden while searching (Q10). While not
// searching, every category is always shown -- even empty ones -- so it stays a valid drop target.
const visibleCategories = computed(() => {
  if (!search.value.trim()) return categories.value
  return categories.value.filter(category => tagsForCategory(category.id).length > 0)
})

const showUncategorized = computed(() => !search.value.trim() || uncategorizedTags.value.length > 0)

const categoryOptionsFor = (excludeCategoryId: string | null) =>
    categories.value
        .filter(category => category.id !== excludeCategoryId)
        .map(category => ({id: category.id, name: category.name}))

// --- Drag and drop -----------------------------------------------------------------------
// No 3rd-party DnD library is used (vue/vuetify components only), so this is wired directly on
// top of the native HTML5 Drag and Drop API. Every drag action also has a non-drag equivalent
// (the "Move to category"/"Move up"/"Move down" menu items in TagCategoryPanel) since native DnD
// isn't touch- or keyboard-operable.
const dragging = ref<{type: 'tag' | 'category'; id: string} | null>(null)
const dragOverKey = ref<string | null>(null)

const UNCATEGORIZED_KEY = '__uncategorized__'

function keyFor(categoryId: string | null) {
  return categoryId ?? UNCATEGORIZED_KEY
}

function onTagDragStart(tagId: string, event: DragEvent) {
  dragging.value = {type: 'tag', id: tagId}
  event.dataTransfer?.setData('text/plain', tagId)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function onCategoryDragStart(categoryId: string, event: DragEvent) {
  dragging.value = {type: 'category', id: categoryId}
  event.dataTransfer?.setData('text/plain', categoryId)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function onDragEnd() {
  dragging.value = null
  dragOverKey.value = null
}

function onPanelDragOver(categoryId: string | null, event: DragEvent) {
  if (!dragging.value) return
  // Categories can't be dropped onto the fixed Uncategorized bucket to reorder -- only tags can.
  if (dragging.value.type === 'category' && categoryId === null) return
  event.preventDefault()
  dragOverKey.value = keyFor(categoryId)
}

function onPanelDragLeave(categoryId: string | null) {
  if (dragOverKey.value === keyFor(categoryId)) dragOverKey.value = null
}

async function onPanelDrop(categoryId: string | null) {
  const current = dragging.value
  dragOverKey.value = null
  dragging.value = null
  if (!current) return

  if (current.type === 'tag') {
    await moveTagToCategory(current.id, categoryId)
  } else if (categoryId !== null) {
    await reorderCategories(current.id, categoryId)
  }
}

async function moveTagToCategory(tagId: string, categoryId: string | null) {
  const tag = tags.value.find(t => t.id === tagId)
  if (!tag || (tag.categoryId ?? null) === categoryId) return

  const previous = tag.categoryId ?? null
  tag.categoryId = categoryId
  try {
    await tagClient.value.update({id: tagId, categoryId})
    toast.success(t('admin.content.tag.moved'))
  } catch (err: any) {
    captureHandledError(err, { context: 'TagTreeEditor.moveTag' })
    tag.categoryId = previous
    console.error('Move tag error:', err)
    toast.error(t('admin.content.tag.moveFailed') + ': ' + (err.message || ''))
  }
}

async function persistCategoryOrder(newOrder: CategoryRow[]) {
  const previous = categories.value
  categories.value = newOrder
  try {
    await Promise.all(newOrder.map((category, index) =>
        categoryClient.value.update({id: category.id, sortOrder: index})
    ))
    newOrder.forEach((category, index) => {
      category.sortOrder = index
    })
    toast.success(t('admin.content.category.reordered'))
  } catch (err: any) {
    captureHandledError(err, { context: 'TagTreeEditor.reorderCategories' })
    categories.value = previous
    console.error('Reorder categories error:', err)
    toast.error(t('admin.content.category.reorderFailed') + ': ' + (err.message || ''))
  }
}

async function reorderCategories(draggedId: string, targetId: string) {
  if (draggedId === targetId) return
  const current = [...categories.value]
  const fromIndex = current.findIndex(c => c.id === draggedId)
  const toIndex = current.findIndex(c => c.id === targetId)
  if (fromIndex === -1 || toIndex === -1) return

  const [moved] = current.splice(fromIndex, 1)
  current.splice(toIndex, 0, moved)
  await persistCategoryOrder(current)
}

async function moveCategoryStep(category: CategoryRow, direction: -1 | 1) {
  const idx = categories.value.findIndex(c => c.id === category.id)
  const swapIdx = idx + direction
  if (idx === -1 || swapIdx < 0 || swapIdx >= categories.value.length) return

  const current = [...categories.value]
  ;[current[idx], current[swapIdx]] = [current[swapIdx], current[idx]]
  await persistCategoryOrder(current)
}

// --- Tag add/edit dialog ------------------------------------------------------------------
const tagDialogOpen = ref(false)
const tagDialogMode = ref<'add' | 'edit'>('add')
const tagDialogTagId = ref<string | null>(null)
const tagDialogName = ref('')
const tagDialogColor = ref(randomColor())
const tagDialogCategoryId = ref<string | null>(null)
const tagDialogSaving = ref(false)

function openAddTagDialog(categoryId: string | null) {
  tagDialogMode.value = 'add'
  tagDialogTagId.value = null
  tagDialogName.value = ''
  tagDialogColor.value = randomColor()
  tagDialogCategoryId.value = categoryId
  tagDialogOpen.value = true
}

function openEditTagDialog(tagId: string) {
  const tag = tags.value.find(t => t.id === tagId)
  if (!tag) return
  tagDialogMode.value = 'edit'
  tagDialogTagId.value = tag.id
  tagDialogName.value = tag.name
  tagDialogColor.value = tag.color || randomColor()
  tagDialogCategoryId.value = tag.categoryId ?? null
  tagDialogOpen.value = true
}

async function saveTagDialog() {
  if (!tagDialogName.value.trim()) return
  tagDialogSaving.value = true
  try {
    if (tagDialogMode.value === 'add') {
      await tagClient.value.create({
        name: tagDialogName.value.trim(),
        slug: slugify(tagDialogName.value),
        color: tagDialogColor.value || undefined,
        categoryId: tagDialogCategoryId.value,
      })
      toast.success(t('admin.content.add.tag.success'))
    } else if (tagDialogTagId.value) {
      await tagClient.value.update({
        id: tagDialogTagId.value,
        name: tagDialogName.value.trim(),
        slug: slugify(tagDialogName.value),
        color: tagDialogColor.value || undefined,
        categoryId: tagDialogCategoryId.value,
      })
      toast.success(t('admin.content.add.tag.success'))
    }
    tagDialogOpen.value = false
    await loadData()
  } catch (err: any) {
    captureHandledError(err, { context: 'TagTreeEditor.saveTag' })
    console.error('Save tag error:', err)
    toast.error(t('admin.content.add.tag.failed') + ': ' + (err.message || ''))
  } finally {
    tagDialogSaving.value = false
  }
}

async function deleteTag(tagId: string) {
  try {
    // Never a hard delete: the tag is marked and every list leaves it out.
    await tagClient.value.update({id: tagId, deletedAt: new Date().toISOString()})
    toast.success(t('admin.content.delete.tag.success'))
    await loadData()
  } catch (err: any) {
    captureHandledError(err, { context: 'TagTreeEditor.deleteTag' })
    console.error('Delete tag error:', err)
    toast.error(t('admin.content.delete.tag.failed') + ': ' + (err.message || ''))
  }
}

// --- Category add/edit dialog --------------------------------------------------------------
const categoryDialogOpen = ref(false)
const categoryDialogMode = ref<'add' | 'edit'>('add')
const categoryDialogCategoryId = ref<string | null>(null)
const categoryDialogName = ref('')
const categoryDialogSaving = ref(false)

function openAddCategoryDialog() {
  categoryDialogMode.value = 'add'
  categoryDialogCategoryId.value = null
  categoryDialogName.value = ''
  categoryDialogOpen.value = true
}

function openEditCategoryDialog(categoryId: string) {
  const category = categories.value.find(c => c.id === categoryId)
  if (!category) return
  categoryDialogMode.value = 'edit'
  categoryDialogCategoryId.value = category.id
  categoryDialogName.value = category.name
  categoryDialogOpen.value = true
}

async function saveCategoryDialog() {
  if (!categoryDialogName.value.trim()) return
  categoryDialogSaving.value = true
  try {
    if (categoryDialogMode.value === 'add') {
      await categoryClient.value.create({
        name: categoryDialogName.value.trim(),
        slug: slugify(categoryDialogName.value),
        sortOrder: categories.value.length,
      })
      toast.success(t('admin.content.add.category.success'))
    } else if (categoryDialogCategoryId.value) {
      await categoryClient.value.update({
        id: categoryDialogCategoryId.value,
        name: categoryDialogName.value.trim(),
        slug: slugify(categoryDialogName.value),
      })
      toast.success(t('admin.content.add.category.success'))
    }
    categoryDialogOpen.value = false
    await loadData()
  } catch (err: any) {
    captureHandledError(err, { context: 'TagTreeEditor.saveCategory' })
    console.error('Save category error:', err)
    toast.error(t('admin.content.add.category.failed') + ': ' + (err.message || ''))
  } finally {
    categoryDialogSaving.value = false
  }
}

async function deleteCategory(categoryId: string) {
  if (tagsForCategory(categoryId).length > 0) {
    toast.error(t('admin.content.category.deleteBlocked'))
    return
  }
  try {
    await categoryClient.value.update({id: categoryId, deletedAt: new Date().toISOString()})
    toast.success(t('admin.content.delete.category.success'))
    await loadData()
  } catch (err: any) {
    captureHandledError(err, { context: 'TagTreeEditor.deleteCategory' })
    console.error('Delete category error:', err)
    toast.error(t('admin.content.delete.category.failed') + ': ' + (err.message || ''))
  }
}

onMounted(loadData)
</script>

<template>
  <div>
    <v-row align="center" class="mb-4" no-gutters>
      <v-col cols="12" md="6" sm="7">
        <v-text-field
            v-model="search"
            :label="t('admin.content.searchTags')"
            clearable
            density="compact"
            hide-details
            prepend-inner-icon="mdi:magnify"
            variant="outlined"
        />
      </v-col>
      <v-col class="sm:ml-auto mt-2 sm:mt-0" cols="12" sm="auto">
        <v-btn color="primary" prepend-icon="mdi:folder-plus-outline" @click="openAddCategoryDialog">
          {{ t('admin.content.add.category.label') }}
        </v-btn>
      </v-col>
    </v-row>

    <v-progress-linear v-if="loading" class="mb-4" color="primary" indeterminate/>

    <TagCategoryPanel
        v-for="(category, index) in visibleCategories"
        :key="category.id"
        :can-move-down="index < visibleCategories.length - 1"
        :can-move-up="index > 0"
        :category="category"
        :category-options="categoryOptionsFor(category.id)"
        :is-drop-target="dragOverKey === keyFor(category.id)"
        :tags="tagsForCategory(category.id)"
        @add-tag="openAddTagDialog(category.id)"
        @category-drag-start="onCategoryDragStart(category.id, $event)"
        @delete-category="deleteCategory(category.id)"
        @delete-tag="deleteTag"
        @drag-end="onDragEnd"
        @edit-category="openEditCategoryDialog(category.id)"
        @edit-tag="openEditTagDialog"
        @move-down="moveCategoryStep(category, 1)"
        @move-tag-to-category="moveTagToCategory"
        @move-up="moveCategoryStep(category, -1)"
        @panel-dragleave="onPanelDragLeave(category.id)"
        @panel-dragover="onPanelDragOver(category.id, $event)"
        @panel-drop="onPanelDrop(category.id)"
        @tag-drag-start="onTagDragStart"
    />

    <TagCategoryPanel
        v-if="showUncategorized"
        :can-move-down="false"
        :can-move-up="false"
        :category="null"
        :category-options="categoryOptionsFor(null)"
        :is-drop-target="dragOverKey === keyFor(null)"
        :tags="uncategorizedTags"
        @delete-tag="deleteTag"
        @drag-end="onDragEnd"
        @edit-tag="openEditTagDialog"
        @move-tag-to-category="moveTagToCategory"
        @panel-dragleave="onPanelDragLeave(null)"
        @panel-dragover="onPanelDragOver(null, $event)"
        @panel-drop="onPanelDrop(null)"
        @tag-drag-start="onTagDragStart"
    />

    <v-alert v-if="!loading && visibleCategories.length === 0 && !showUncategorized" type="info" variant="tonal">
      {{ t('admin.content.no.categories') }}
    </v-alert>

    <!-- Add/Edit tag dialog -->
    <v-dialog v-model="tagDialogOpen" max-width="480">
      <v-card class="">
        <v-card-title class="p-4">
          {{ tagDialogMode === 'add' ? t('admin.content.add.tag.label') : t('admin.content.edit.tag') }}
        </v-card-title>
        <v-card-text class="flex flex-col gap-4">
          <v-text-field
              v-model="tagDialogName"
              :label="t('admin.content.new.tag')"
              autofocus
              density="compact"
              hide-details
              variant="outlined"
              @keyup.enter="saveTagDialog"
          />
          <BottomSheetSelect
              v-model="tagDialogCategoryId"
              :items="[{title: t('admin.content.uncategorized'), value: null}, ...categories.map(c => ({title: c.name, value: c.id}))]"
              :label="t('admin.content.category.label')"
              density="compact"
              hide-details
              item-title="title"
              item-value="value"
              variant="outlined"
          />
          <div class="flex items-center gap-2">
            <BottomSheetMenu :close-on-content-click="false" :title="t('admin.content.tag.color')" location="bottom">
              <template #activator="{props: mp}">
                <v-btn :style="{background: tagDialogColor}" :title="t('admin.content.tag.color')" icon size="small" v-bind="mp"/>
              </template>
              <v-color-picker v-model="tagDialogColor" :modes="['hex']" class="mx-auto" mode="hex"/>
            </BottomSheetMenu>
            <span class="text-xs text-medium-emphasis uppercase">{{ tagDialogColor }}</span>
          </div>
        </v-card-text>
        <v-card-actions class="p-4 pt-0">
          <v-spacer/>
          <v-btn prepend-icon="mdi:close" @click="tagDialogOpen = false">{{ t('common.cancel') }}</v-btn>
          <v-btn prepend-icon="mdi:content-save-outline" :loading="tagDialogSaving" color="primary" @click="saveTagDialog">
            {{ t('common.save') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Add/Edit category dialog -->
    <v-dialog v-model="categoryDialogOpen" max-width="440">
      <v-card class="">
        <v-card-title class="p-4">
          {{ categoryDialogMode === 'add' ? t('admin.content.add.category.label') : t('admin.content.edit.category') }}
        </v-card-title>
        <v-card-text>
          <v-text-field
              v-model="categoryDialogName"
              :label="t('admin.content.new.category')"
              autofocus
              density="compact"
              hide-details
              variant="outlined"
              @keyup.enter="saveCategoryDialog"
          />
        </v-card-text>
        <v-card-actions class="p-4 pt-0">
          <v-spacer/>
          <v-btn prepend-icon="mdi:close" @click="categoryDialogOpen = false">{{ t('common.cancel') }}</v-btn>
          <v-btn prepend-icon="mdi:content-save-outline" :loading="categoryDialogSaving" color="primary" @click="saveCategoryDialog">
            {{ t('common.save') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
