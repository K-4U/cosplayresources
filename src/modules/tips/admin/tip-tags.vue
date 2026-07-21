<script lang="ts" setup>
definePage({
  meta: {
    action: 'admin',
    subject: 'Tip',
    adminCard: {icon: 'mdi:tag-multiple-outline', title: 'Tip Tags', description: 'Manage tags used to categorise tips'}
  }
})
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()

const tags = ref<Schema['TipTag']['type'][]>([])
const categories = ref<Schema['TipTagCategory']['type'][]>([])
const newTagName = ref('')
const newTagColor = ref(randomColor())
const newTagCategoryId = ref<string | null>(null)
const loading = ref(false)

const editingId = ref<string | null>(null)
const editName = ref('')
const editColor = ref('')
const editCategoryId = ref<string | null>(null)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.tipTags.breadcrumb'), disabled: true}
]

const categoryById = computed(() => categories.value.reduce<Record<string, Schema['TipTagCategory']['type']>>((acc, category) => {
  acc[category.id] = category
  return acc
}, {}))

const categoryOptions = computed(() => [
  {title: t('admin.content.uncategorized'), value: null},
  ...categories.value.map(category => ({title: category.name, value: category.id}))
])

function randomColor(): string {
  const hue = Math.floor(Math.random() * 360)
  return hslToHex(hue, 65, 55)
}

function hslToHex(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('')
}

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

function sortCategories(items: Schema['TipTagCategory']['type'][]) {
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

function categoryNameFor(categoryId: string | null | undefined) {
  if (!categoryId) return t('admin.content.uncategorized')
  return categoryById.value[categoryId]?.name ?? t('admin.content.uncategorized')
}

async function fetchTags() {
  const {data} = await client.models.TipTag.list({})
  tags.value = [...data].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
}

async function fetchCategories() {
  const {data} = await client.models.TipTagCategory.list({})
  categories.value = sortCategories(data)
}

async function loadData() {
  loading.value = true
  try {
    await Promise.all([fetchTags(), fetchCategories()])
  } catch (err) {
    console.error('Fetch tip tag admin data error:', err)
  } finally {
    loading.value = false
  }
}

async function addTag() {
  if (!newTagName.value.trim()) return
  loading.value = true
  try {
    await client.models.TipTag.create({
      name: newTagName.value.trim(),
      slug: slugify(newTagName.value),
      color: newTagColor.value || undefined,
      categoryId: newTagCategoryId.value || null
    }, {authMode: 'userPool'})
    newTagName.value = ''
    newTagColor.value = randomColor()
    newTagCategoryId.value = null
    toast.success(t('admin.content.addTagSuccess'))
    await loadData()
  } catch (err: any) {
    console.error('Add tag error:', err)
    toast.error(t('admin.content.addTagFailed') + ': ' + (err.message || ''))
  } finally {
    loading.value = false
  }
}

function startEdit(tag: Schema['TipTag']['type']) {
  editingId.value = tag.id
  editName.value = tag.name ?? ''
  editColor.value = tag.color ?? randomColor()
  editCategoryId.value = tag.categoryId ?? null
}

function cancelEdit() {
  editingId.value = null
}

async function saveEdit(tag: Schema['TipTag']['type']) {
  if (!editName.value.trim()) return
  try {
    await client.models.TipTag.update({
      id: tag.id,
      name: editName.value.trim(),
      slug: slugify(editName.value),
      color: editColor.value,
      categoryId: editCategoryId.value || null
    }, {authMode: 'userPool'})
    toast.success(t('admin.content.addTagSuccess'))
    editingId.value = null
    await loadData()
  } catch (err: any) {
    console.error('Update tag error:', err)
    toast.error(t('admin.content.addTagFailed') + ': ' + (err.message || ''))
  }
}

async function deleteTag(id: string) {
  try {
    await client.models.TipTag.delete({id}, {authMode: 'userPool'})
    toast.success(t('admin.content.deleteTagSuccess'))
    await loadData()
  } catch (err: any) {
    console.error('Delete tag error:', err)
    toast.error(t('admin.content.deleteTagFailed') + ': ' + (err.message || ''))
  }
}

onMounted(loadData)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-headline-medium mb-6">{{ t('admin.tipTags.title') }}</h1>

    <v-card :loading="loading" class="tactile-card" elevation="0" max-width="900">
      <v-card-title class="pa-4">{{ t('admin.tipTags.title') }}</v-card-title>
      <v-card-text>
        <v-row align="center" class="mb-4">
          <v-col cols="12" md="4" sm="6">
            <v-text-field
                v-model="newTagName"
                :label="t('admin.content.newTag')"
                density="compact"
                hide-details
                variant="outlined"
                @keyup.enter="addTag"
            />
          </v-col>
          <v-col cols="12" md="4" sm="6">
            <v-select
                v-model="newTagCategoryId"
                :items="categoryOptions"
                :label="t('admin.content.category')"
                density="compact"
                hide-details
                item-title="title"
                item-value="value"
                variant="outlined"
            />
          </v-col>
          <v-col class="d-flex align-center ga-2" cols="auto">
            <v-menu :close-on-content-click="false" location="bottom">
              <template #activator="{props: mp}">
                <v-btn
                    :style="{background: newTagColor}"
                    :title="t('admin.content.tagColor')"
                    icon
                    size="small"
                    v-bind="mp"
                    variant="tonal"
                />
              </template>
              <v-color-picker v-model="newTagColor" :modes="['hex']" mode="hex"/>
            </v-menu>
            <span class="text-body-small text-medium-emphasis text-uppercase">{{ newTagColor }}</span>
          </v-col>
          <v-col class="ml-sm-auto" cols="12" sm="auto">
            <v-btn color="primary" @click="addTag">
              {{ t('admin.content.addTag') }}
            </v-btn>
          </v-col>
        </v-row>

        <v-list border rounded="lg">
          <template v-for="tag in tags" :key="tag.id">
            <v-list-item v-if="editingId !== tag.id" class="py-2">
              <template #prepend>
                <v-chip :color="tag.color || 'primary'" class="mr-3" size="small" variant="tonal">
                  {{ tag.name }}
                </v-chip>
              </template>
              <v-list-item-subtitle class="text-body-small">
                {{ tag.slug }} · {{ categoryNameFor(tag.categoryId) }}
              </v-list-item-subtitle>
              <template #append>
                <v-btn color="primary" icon="mdi:pencil" variant="text" @click="startEdit(tag)"/>
                <ConfirmDialog :message="t('admin.content.deleteTagConfirm')" @confirm="deleteTag(tag.id)">
                  <template #activator="{props: dp}">
                    <v-btn color="error" icon="mdi:delete" v-bind="dp" variant="text"/>
                  </template>
                </ConfirmDialog>
              </template>
            </v-list-item>

            <v-list-item v-else class="py-3">
              <v-row align="center" class="ga-2" no-gutters>
                <v-col cols="12" md="4" sm="5">
                  <v-text-field
                      v-model="editName"
                      :label="t('admin.content.newTag')"
                      autofocus
                      density="compact"
                      hide-details
                      variant="outlined"
                      @keyup.enter="saveEdit(tag)"
                      @keyup.escape="cancelEdit"
                  />
                </v-col>
                <v-col cols="12" md="4" sm="5">
                  <v-select
                      v-model="editCategoryId"
                      :items="categoryOptions"
                      :label="t('admin.content.category')"
                      density="compact"
                      hide-details
                      item-title="title"
                      item-value="value"
                      variant="outlined"
                  />
                </v-col>
                <v-col class="d-flex align-center ga-2" cols="auto">
                  <v-menu :close-on-content-click="false" location="bottom">
                    <template #activator="{props: mp}">
                      <v-btn
                          :style="{background: editColor}"
                          :title="t('admin.content.tagColor')"
                          icon
                          size="small"
                          v-bind="mp"
                          variant="tonal"
                      />
                    </template>
                    <v-color-picker v-model="editColor" :modes="['hex']" mode="hex"/>
                  </v-menu>
                  <span class="text-body-small text-medium-emphasis text-uppercase">{{ editColor }}</span>
                </v-col>
                <v-col class="ml-auto d-flex ga-1" cols="auto">
                  <v-btn color="success" icon="mdi:check" size="small" variant="tonal" @click="saveEdit(tag)"/>
                  <v-btn icon="mdi:close" size="small" variant="text" @click="cancelEdit"/>
                </v-col>
              </v-row>
            </v-list-item>
          </template>

          <v-list-item v-if="!loading && tags.length === 0">
            <v-list-item-title class="text-medium-emphasis font-italic">{{
                t('admin.content.noTags')
              }}
            </v-list-item-title>
          </v-list-item>
        </v-list>
      </v-card-text>
    </v-card>
  </v-container>
</template>
