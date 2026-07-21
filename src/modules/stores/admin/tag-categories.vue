<script lang="ts" setup>
definePage({
  meta: {
    action: 'admin',
    subject: 'Store',
    adminCard: {
      icon: 'mdi:folder-multiple-outline',
      title: 'Store Tag Categories',
      description: 'Manage categories used to group store tags'
    }
  }
})
import {onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()

const categories = ref<Schema['StoreTagCategory']['type'][]>([])
const newCategoryName = ref('')
const newCategorySortOrder = ref('')
const loading = ref(false)

const editingId = ref<string | null>(null)
const editName = ref('')
const editSortOrder = ref('')

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.storeTagCategories.breadcrumb'), disabled: true}
]

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

function parseSortOrder(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return null

  const parsed = Number.parseInt(trimmed, 10)
  return Number.isNaN(parsed) ? null : parsed
}

function sortCategories(items: Schema['StoreTagCategory']['type'][]) {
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

async function fetchCategories() {
  loading.value = true
  try {
    const {data} = await client.models.StoreTagCategory.list({})
    categories.value = sortCategories(data)
  } catch (err) {
    console.error('Fetch store tag categories error:', err)
  } finally {
    loading.value = false
  }
}

async function addCategory() {
  if (!newCategoryName.value.trim()) return
  loading.value = true
  try {
    await client.models.StoreTagCategory.create({
      name: newCategoryName.value.trim(),
      slug: slugify(newCategoryName.value),
      sortOrder: parseSortOrder(newCategorySortOrder.value)
    }, {authMode: 'userPool'})
    newCategoryName.value = ''
    newCategorySortOrder.value = ''
    toast.success(t('admin.content.addCategorySuccess'))
    await fetchCategories()
  } catch (err: any) {
    console.error('Add store tag category error:', err)
    toast.error(t('admin.content.addCategoryFailed') + ': ' + (err.message || ''))
  } finally {
    loading.value = false
  }
}

function startEdit(category: Schema['StoreTagCategory']['type']) {
  editingId.value = category.id
  editName.value = category.name ?? ''
  editSortOrder.value = category.sortOrder?.toString() ?? ''
}

function cancelEdit() {
  editingId.value = null
}

async function saveEdit(category: Schema['StoreTagCategory']['type']) {
  if (!editName.value.trim()) return
  try {
    await client.models.StoreTagCategory.update({
      id: category.id,
      name: editName.value.trim(),
      slug: slugify(editName.value),
      sortOrder: parseSortOrder(editSortOrder.value)
    }, {authMode: 'userPool'})
    toast.success(t('admin.content.addCategorySuccess'))
    editingId.value = null
    await fetchCategories()
  } catch (err: any) {
    console.error('Update store tag category error:', err)
    toast.error(t('admin.content.addCategoryFailed') + ': ' + (err.message || ''))
  }
}

async function deleteCategory(id: string) {
  try {
    await client.models.StoreTagCategory.delete({id}, {authMode: 'userPool'})
    toast.success(t('admin.content.deleteCategorySuccess'))
    await fetchCategories()
  } catch (err: any) {
    console.error('Delete store tag category error:', err)
    toast.error(t('admin.content.deleteCategoryFailed') + ': ' + (err.message || ''))
  }
}

onMounted(fetchCategories)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-headline-medium mb-6">{{ t('admin.storeTagCategories.title') }}</h1>

    <v-card :loading="loading" class="tactile-card" elevation="0" max-width="820">
      <v-card-title class="pa-4">{{ t('admin.storeTagCategories.title') }}</v-card-title>
      <v-card-text>
        <v-row align="center" class="mb-4">
          <v-col cols="12" md="6" sm="7">
            <v-text-field
                v-model="newCategoryName"
                :label="t('admin.content.newCategory')"
                density="compact"
                hide-details
                variant="outlined"
                @keyup.enter="addCategory"
            />
          </v-col>
          <v-col cols="12" md="3" sm="5">
            <v-text-field
                v-model="newCategorySortOrder"
                :label="t('admin.content.sortOrder')"
                density="compact"
                hide-details
                inputmode="numeric"
                type="number"
                variant="outlined"
                @keyup.enter="addCategory"
            />
          </v-col>
          <v-col class="ml-sm-auto" cols="12" sm="auto">
            <v-btn color="primary" @click="addCategory">
              {{ t('admin.content.addCategory') }}
            </v-btn>
          </v-col>
        </v-row>

        <v-list border rounded="lg">
          <template v-for="category in categories" :key="category.id">
            <v-list-item v-if="editingId !== category.id" class="py-2">
              <template #prepend>
                <v-chip class="mr-3" color="primary" size="small" variant="tonal">
                  {{ category.name }}
                </v-chip>
              </template>
              <v-list-item-subtitle class="text-body-small">
                {{ category.slug }} · {{ t('admin.content.sortOrder') }}: {{ category.sortOrder ?? '—' }}
              </v-list-item-subtitle>
              <template #append>
                <v-btn color="primary" icon="mdi:pencil" variant="text" @click="startEdit(category)"/>
                <ConfirmDialog :message="t('admin.content.deleteCategoryConfirm')" @confirm="deleteCategory(category.id)">
                  <template #activator="{props: dp}">
                    <v-btn color="error" icon="mdi:delete" v-bind="dp" variant="text"/>
                  </template>
                </ConfirmDialog>
              </template>
            </v-list-item>

            <v-list-item v-else class="py-3">
              <v-row align="center" class="ga-2" no-gutters>
                <v-col cols="12" md="5" sm="6">
                  <v-text-field
                      v-model="editName"
                      :label="t('admin.content.newCategory')"
                      autofocus
                      density="compact"
                      hide-details
                      variant="outlined"
                      @keyup.enter="saveEdit(category)"
                      @keyup.escape="cancelEdit"
                  />
                </v-col>
                <v-col cols="12" md="3" sm="4">
                  <v-text-field
                      v-model="editSortOrder"
                      :label="t('admin.content.sortOrder')"
                      density="compact"
                      hide-details
                      inputmode="numeric"
                      type="number"
                      variant="outlined"
                      @keyup.enter="saveEdit(category)"
                      @keyup.escape="cancelEdit"
                  />
                </v-col>
                <v-col class="ml-auto d-flex ga-1" cols="auto">
                  <v-btn color="success" icon="mdi:check" size="small" variant="tonal" @click="saveEdit(category)"/>
                  <v-btn icon="mdi:close" size="small" variant="text" @click="cancelEdit"/>
                </v-col>
              </v-row>
            </v-list-item>
          </template>

          <v-list-item v-if="!loading && categories.length === 0">
            <v-list-item-title class="text-medium-emphasis font-italic">
              {{ t('admin.content.noCategories') }}
            </v-list-item-title>
          </v-list-item>
        </v-list>
      </v-card-text>
    </v-card>
  </v-container>
</template>
