<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'
import {slugify} from '@/utils/slugify'
import TagCategoryPanel from '@/components/admin/TagCategoryPanel.vue'
import TagCategoryEditDialog, {type CategoryFormValues} from '@/components/admin/TagCategoryEditDialog.vue'
import TagDeleteDialog from '@/components/admin/TagDeleteDialog.vue'
import TagEditDialog, {type TagFormValues} from '@/components/admin/TagEditDialog.vue'
import TagMergeDialog from '@/components/admin/TagMergeDialog.vue'
import {tagNameProblem, type TagRuleTag} from '@/utils/tagRules'

interface TagRow {
  id: string
  name: string
  slug: string
  categoryId?: string | null
}

interface CategoryRow {
  id: string
  name: string
  slug: string
  color?: string | null
  sortOrder?: number | null
}

/**
 * Generic tags+categories treelist editor, shared by the Tip and Store admin pages.
 * Both model pairs (StoreTag/StoreTagCategory and TipTag/TipTagCategory) share nearly the same
 * shape (name/slug/categoryId for tags, name/slug/sortOrder for categories), so a single
 * component driven by the model name is used instead of duplicating the page twice. The difference:
 * a tip tag always has a category and its name can return in another one; a store tag can do without a
 * category and its name exists once, because its chip shows only the name.
 */
const props = defineProps<{
  tagModelName: 'StoreTag' | 'TipTag'
  categoryModelName: 'StoreTagCategory' | 'TipTagCategory'
}>()

const {t} = useI18n()
const categoryRequired = computed(() => props.tagModelName === 'TipTag')
const uniqueNames = computed(() => props.tagModelName === 'StoreTag')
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

// A tip tag belongs in a category, so there the bucket only shows while something still has to be sorted.
const showUncategorized = computed(() => uncategorizedTags.value.length > 0 || (!categoryRequired.value && !search.value.trim()))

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
  // Tip tags cannot go there either: they always have a category.
  if (categoryId === null && (dragging.value.type === 'category' || categoryRequired.value)) return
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

  const problem = tagNameProblem({id: tag.id, name: tag.name, categoryId}, tags.value, categories.value, {uniqueNames: uniqueNames.value})
  if (problem?.kind === 'duplicate') return openMergeDialog(tag, problem.tag)
  if (problem) {
    toast.error(t('admin.content.rules.sameAsCategory'))
    return
  }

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

// --- Tag dialogs ----------------------------------------------------------------------------
const tagDialogOpen = ref(false)
const editedTag = ref<TagRow | null>(null)
const newTagCategoryId = ref<string | null>(null)
const tagDialogSaving = ref(false)

function openAddTagDialog(categoryId: string | null) {
  editedTag.value = null
  newTagCategoryId.value = categoryId
  tagDialogOpen.value = true
}

function openEditTagDialog(tagId: string) {
  editedTag.value = tags.value.find(t => t.id === tagId) ?? null
  tagDialogOpen.value = !!editedTag.value
}

async function saveTag(values: TagFormValues) {
  tagDialogSaving.value = true
  try {
    const fields = {...values, slug: slugify(values.name)}
    if (editedTag.value) await tagClient.value.update({id: editedTag.value.id, ...fields})
    else await tagClient.value.create(fields)
    toast.success(t('admin.content.add.tag.success'))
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

const mergeDialogOpen = ref(false)
const mergeSource = ref<TagRuleTag | null>(null)
const mergeTarget = ref<TagRuleTag | null>(null)

/** Moving or renaming a tag onto a name its category already has ends here too, with both tags filled in. */
function openMergeDialog(source: TagRuleTag | null | undefined, target: TagRuleTag | null = null) {
  if (!source) return
  tagDialogOpen.value = false
  mergeSource.value = source
  mergeTarget.value = target
  mergeDialogOpen.value = true
}

const deleteDialogOpen = ref(false)
const deletedTag = ref<TagRow | null>(null)

function openDeleteDialog(tagId: string) {
  deletedTag.value = tags.value.find(t => t.id === tagId) ?? null
  deleteDialogOpen.value = !!deletedTag.value
}

// --- Category add/edit dialog --------------------------------------------------------------
const categoryDialogOpen = ref(false)
const editedCategory = ref<CategoryRow | null>(null)
const categoryDialogSaving = ref(false)

function openAddCategoryDialog() {
  editedCategory.value = null
  categoryDialogOpen.value = true
}

function openEditCategoryDialog(categoryId: string) {
  editedCategory.value = categories.value.find(c => c.id === categoryId) ?? null
  categoryDialogOpen.value = !!editedCategory.value
}

async function saveCategory(values: CategoryFormValues) {
  categoryDialogSaving.value = true
  try {
    const fields = {...values, slug: slugify(values.name)}
    if (editedCategory.value) await categoryClient.value.update({id: editedCategory.value.id, ...fields})
    else await categoryClient.value.create({...fields, sortOrder: categories.value.length})
    toast.success(t('admin.content.add.category.success'))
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
  if (tags.value.some(tag => tag.categoryId === categoryId)) {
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
        :category-required="categoryRequired"
        :category-options="categoryOptionsFor(category.id)"
        :is-drop-target="dragOverKey === keyFor(category.id)"
        :tags="tagsForCategory(category.id)"
        @add-tag="openAddTagDialog(category.id)"
        @category-drag-start="onCategoryDragStart(category.id, $event)"
        @delete-category="deleteCategory(category.id)"
        @delete-tag="openDeleteDialog"
        @merge-tag="openMergeDialog(tags.find(tag => tag.id === $event))"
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
        :category-required="categoryRequired"
        :category-options="categoryOptionsFor(null)"
        :is-drop-target="dragOverKey === keyFor(null)"
        :tags="uncategorizedTags"
        @delete-tag="openDeleteDialog"
        @merge-tag="openMergeDialog(tags.find(tag => tag.id === $event))"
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

    <TagEditDialog
        v-model="tagDialogOpen"
        :categories="categories"
        :category-id="newTagCategoryId"
        :category-required="categoryRequired"
        :saving="tagDialogSaving"
        :tag="editedTag"
        :tags="tags"
        :unique-names="uniqueNames"
        @clash="openMergeDialog(editedTag, $event)"
        @save="saveTag"
    />
    <TagMergeDialog
        v-model="mergeDialogOpen"
        :categories="categories"
        :model="tagModelName"
        :source="mergeSource"
        :tags="tags"
        :target="mergeTarget"
        @merged="loadData"
    />
    <TagDeleteDialog
        v-model="deleteDialogOpen"
        :model="tagModelName"
        :tag="deletedTag"
        @deleted="loadData"
        @merge="openMergeDialog(deletedTag)"
    />
    <TagCategoryEditDialog
        v-model="categoryDialogOpen"
        :category="editedCategory"
        :saving="categoryDialogSaving"
        :tags="tags"
        @save="saveCategory"
    />
  </div>
</template>
