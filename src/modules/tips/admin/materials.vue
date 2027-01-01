<script lang="ts" setup>
definePage({
  meta: {
    titleKey: 'pageTitles.admin.materials',
    action: 'admin',
    subject: 'Tip',
    adminCard: {
      icon: 'mdi:package-variant-closed',
      title: 'Materials',
      description: 'Manage the crafting materials reference database'
    }
  }
})

import {computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef} from 'vue'
import {useI18n} from 'vue-i18n'
import {useSearchFieldAction} from '@/composables/useSearchFieldAction'
import {usePageActions} from '@/composables/usePageActions'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import MaterialMappingRow from '@/modules/tips/components/admin/MaterialMappingRow.vue'
import {useMaterialNames} from '@/modules/tips/composables/useMaterialNames'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

interface MaterialRowTag {
  mappingId: string
  tagId: string | null
  name: string
  missing?: boolean
}

interface MaterialRow {
  name: string
  lower: string
  rowId: string
  isUnmapped: boolean
  tags: MaterialRowTag[]
}

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const materialNames = useMaterialNames()

const mappings = ref<Schema['MaterialMapping']['type'][]>([])
const storeTags = ref<Schema['StoreTag']['type'][]>([])
const storeTagCategories = ref<Schema['StoreTagCategory']['type'][]>([])
const loading = ref(false)
const search = ref('')
const searchField = useTemplateRef<{ focus: () => void }>('searchField')
useSearchFieldAction(searchField)
usePageActions(() => [
  {id: 'list.add', labelKey: 'admin.materials.add.material.name', icon: 'mdi:plus', run: openAddMaterialDialog},
])
const unmappedOnly = ref(false)
const addMaterialDialogOpen = ref(false)
const addMaterialName = ref('')
const savingMaterialName = ref(false)
const savingTagsForMaterial = ref<string | null>(null)
const removingMappingId = ref<string | null>(null)
const highlightedMaterialLower = ref<string | null>(null)
const listContainer = ref<HTMLElement | null>(null)
let highlightTimeout: ReturnType<typeof setTimeout> | null = null

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.materials.breadcrumb')},
])

const storeTagById = computed(() => storeTags.value.reduce<Record<string, Schema['StoreTag']['type']>>((acc, tag) => {
  acc[tag.id] = tag
  return acc
}, {}))

const materialRows = computed<MaterialRow[]>(() => {
  const mappingsByLower = new Map<string, Schema['MaterialMapping']['type'][]>()

  for (const mapping of mappings.value) {
    const lower = mapping.materialName.trim().toLowerCase()
    if (!mappingsByLower.has(lower)) mappingsByLower.set(lower, [])
    mappingsByLower.get(lower)?.push(mapping)
  }

  return materialNames.names.value
      .map((name) => {
        const lower = name.toLowerCase()
        const rowMappings = mappingsByLower.get(lower) ?? []
        const tags = rowMappings
            .filter(mapping => Boolean(mapping.tagId))
            .map<MaterialRowTag>((mapping) => {
              const linkedTag = mapping.tagId ? storeTagById.value[mapping.tagId] : undefined
              return {
                mappingId: mapping.id,
                tagId: mapping.tagId ?? null,
                name: linkedTag?.name ?? t('admin.materials.missingTag'),
                missing: !linkedTag,
              }
            })
            .sort((a, b) => a.name.localeCompare(b.name))

        const hasValidTag = tags.some(tag => !tag.missing)

        return {
          name,
          lower,
          rowId: materialRowId(lower),
          isUnmapped: !hasValidTag,
          tags,
        }
      })
      .sort((a, b) => {
        if (a.isUnmapped !== b.isUnmapped) return a.isUnmapped ? -1 : 1
        return a.name.localeCompare(b.name)
      })
})

const filteredRows = computed(() => {
  const needle = (search.value ?? '').trim().toLowerCase()
  return materialRows.value.filter((row) => {
    const matchesSearch = !needle || row.name.toLowerCase().includes(needle)
    const matchesFilter = !unmappedOnly.value || row.isUnmapped
    return matchesSearch && matchesFilter
  })
})

const filterAnnouncement = computed(() => t('admin.materials.resultsSummary', {count: filteredRows.value.length}))

async function loadMappings() {
  const allMappings: Schema['MaterialMapping']['type'][] = []
  let nextToken: string | undefined = undefined

  do {
    const result: any = await client.models.MaterialMapping.list({limit: 100, nextToken} as any)
    allMappings.push(...(result.data ?? []))
    nextToken = result.nextToken ?? undefined
  } while (nextToken)

  mappings.value = allMappings
}

async function loadStoreTags() {
  const allTags: Schema['StoreTag']['type'][] = []
  let nextToken: string | undefined = undefined

  do {
    const result: any = await client.models.StoreTag.list({limit: 100, nextToken, filter: {deletedAt: {attributeExists: false}}} as any)
    allTags.push(...(result.data ?? []))
    nextToken = result.nextToken ?? undefined
  } while (nextToken)

  storeTags.value = allTags.sort((a, b) => a.name.localeCompare(b.name))
}

async function loadStoreTagCategories() {
  const {data} = await client.models.StoreTagCategory.list({filter: {deletedAt: {attributeExists: false}}})
  storeTagCategories.value = data
}

async function loadData() {
  loading.value = true
  try {
    await Promise.all([
      loadMappings(),
      loadStoreTags(),
      loadStoreTagCategories(),
      materialNames.load(),
    ])
  } finally {
    loading.value = false
  }
}

function materialRowId(lower: string) {
  return `material-row-${encodeURIComponent(lower)}`
}

async function focusMaterialRow(rawName: string, options: {reveal?: boolean} = {}) {
  const canonicalName = materialNames.resolveCanonical(rawName)
  const lower = canonicalName.toLowerCase()
  highlightedMaterialLower.value = lower

  if (highlightTimeout) clearTimeout(highlightTimeout)
  highlightTimeout = setTimeout(() => {
    highlightedMaterialLower.value = null
  }, 2500)

  if (options.reveal) {
    search.value = canonicalName
    unmappedOnly.value = false
  }

  await nextTick()

  const row = document.getElementById(materialRowId(lower))
  if (row instanceof HTMLElement) {
    row.scrollIntoView({behavior: 'smooth', block: 'center'})
    row.focus()
    return
  }

  listContainer.value?.focus()
}

function openAddMaterialDialog() {
  addMaterialName.value = ''
  addMaterialDialogOpen.value = true
}

async function saveMaterialName() {
  const rawName = addMaterialName.value.trim()
  if (!rawName) return

  const canonicalName = materialNames.resolveCanonical(rawName)
  const exists = materialNames.names.value.some(name => name.toLowerCase() === canonicalName.toLowerCase())

  if (exists) {
    addMaterialDialogOpen.value = false
    addMaterialName.value = ''
    toast.success(t('admin.materials.material.existsJumped', {material: canonicalName}))
    await focusMaterialRow(canonicalName, {reveal: true})
    return
  }

  savingMaterialName.value = true
  try {
    await client.models.MaterialMapping.create({
      materialName: canonicalName,
    })

    addMaterialDialogOpen.value = false
    addMaterialName.value = ''
    toast.success(t('admin.materials.material.added'))
    await loadData()
    await focusMaterialRow(canonicalName, {reveal: true})
  } catch (error) {
    captureHandledError(error, {context: 'TipsMaterials.addMaterial'})
    console.error(error)
    toast.error(t('admin.materials.material.addFailed'))
  } finally {
    savingMaterialName.value = false
  }
}

async function addTagsToMaterial(materialName: string, tagIds: string[]) {
  const canonicalName = materialNames.resolveCanonical(materialName)
  const lower = canonicalName.toLowerCase()
  const existingTagIds = new Set(
      mappings.value
          .filter(mapping => mapping.materialName.trim().toLowerCase() === lower)
          .map(mapping => mapping.tagId)
          .filter((tagId): tagId is string => Boolean(tagId))
  )
  const uniqueTagIds = [...new Set(tagIds)].filter(tagId => !existingTagIds.has(tagId))

  if (!uniqueTagIds.length) return

  savingTagsForMaterial.value = lower
  try {
    await Promise.all(uniqueTagIds.map(tagId =>
        client.models.MaterialMapping.create({
          materialName: canonicalName,
          tagId,
        })
    ))

    toast.success(t('admin.materials.tags.added'))
    await loadData()
    // No `reveal` here: the row was already visible under the current
    // search/filter when the tag was added, so don't hijack the search box.
    await focusMaterialRow(canonicalName)
  } catch (error) {
    captureHandledError(error, {context: 'TipsMaterials.addTagsToMaterial'})
    console.error(error)
    toast.error(t('admin.materials.tags.addFailed'))
  } finally {
    savingTagsForMaterial.value = null
  }
}

async function deleteMapping(mappingId: string) {
  const mapping = mappings.value.find(item => item.id === mappingId)
  removingMappingId.value = mappingId

  try {
    await client.models.MaterialMapping.delete({id: mappingId})
    toast.success(t('admin.materials.tag.removed'))
    await loadData()

    if (mapping?.materialName) {
      await focusMaterialRow(mapping.materialName)
    } else {
      await nextTick()
      listContainer.value?.focus()
    }
  } catch (error) {
    captureHandledError(error, {context: 'TipsMaterials.deleteMapping'})
    console.error(error)
    toast.error(t('admin.materials.tag.removeFailed'))
  } finally {
    removingMappingId.value = null
  }
}

onMounted(loadData)
onBeforeUnmount(() => {
  if (highlightTimeout) clearTimeout(highlightTimeout)
})
</script>

<template>
  <v-container class="py-8">
    <AppBreadcrumbs :items="breadcrumbs" class="mb-4"/>

    <div class="mb-6">
      <h1 class="text-[28px] leading-9 font-heading font-bold mb-2">{{ t('admin.materials.title') }}</h1>
      <p class="text-base text-medium-emphasis">{{ t('admin.materials.description') }}</p>
    </div>

    <v-card class="">
      <v-card-text class="p-4 sm:p-5 flex flex-col gap-4">
        <div class="flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
          <div>
            <h2 class="text-base font-medium">{{ t('admin.materials.title') }}</h2>
            <p class="text-sm text-medium-emphasis">
              {{ t('admin.materials.listDescription') }}
            </p>
          </div>

          <v-btn color="primary" prepend-icon="mdi:plus" @click="openAddMaterialDialog">
            {{ t('admin.materials.add.material.name') }}
          </v-btn>
        </div>

        <v-row>
          <v-col cols="12" lg="8">
            <v-text-field
                ref="searchField"
                v-model="search"
                :aria-label="t('admin.materials.search.label')"
                :label="t('admin.materials.search.label')"
                :placeholder="t('admin.materials.search.placeholder')"
                clearable
                hide-details="auto"
                prepend-inner-icon="mdi:magnify"
                variant="outlined"
            />
          </v-col>
          <v-col class="flex items-center" cols="12" lg="4">
            <v-switch
                v-model="unmappedOnly"
                :label="t('admin.materials.unmapped.only')"
                color="warning"
                hide-details
                inset
            />
          </v-col>
        </v-row>

        <div aria-live="polite" class="sr-only">{{ filterAnnouncement }}</div>

        <v-progress-linear v-if="loading" color="primary" indeterminate/>

        <div
            v-else
            ref="listContainer"
            class="flex flex-col gap-3"
            tabindex="-1"
        >
          <MaterialMappingRow
              v-for="row in filteredRows"
              :key="row.lower"
              :highlighted="highlightedMaterialLower === row.lower"
              :loading="savingTagsForMaterial === row.lower"
              :removing-mapping-id="removingMappingId"
              :row="row"
              :store-tag-categories="storeTagCategories"
              :store-tags="storeTags"
              @add-tags="addTagsToMaterial"
              @remove-tag="deleteMapping"
          />

          <v-alert v-if="!materialRows.length" type="info" variant="tonal">
            {{ t('admin.materials.no.mappings') }}
          </v-alert>
          <v-alert v-else-if="!filteredRows.length" type="info" variant="tonal">
            {{ t('admin.materials.no.results') }}
          </v-alert>
        </div>
      </v-card-text>
    </v-card>

    <v-dialog v-model="addMaterialDialogOpen" max-width="460">
      <v-card class="">
        <v-card-title class="p-4 text-base font-medium">
          {{ t('admin.materials.add.material.dialog.title') }}
        </v-card-title>
        <v-card-text class="px-4 pb-0 flex flex-col gap-4">
          <p class="text-sm text-medium-emphasis">
            {{ t('admin.materials.add.material.dialog.description') }}
          </p>
          <v-text-field
              v-model="addMaterialName"
              :aria-label="t('admin.materials.material.name')"
              :label="t('admin.materials.material.name')"
              autofocus
              hide-details="auto"
              variant="outlined"
              @keydown.enter.prevent="saveMaterialName"
          />
        </v-card-text>
        <v-card-actions class="p-4 gap-2">
          <v-spacer/>
          <v-btn prepend-icon="mdi:close" @click="addMaterialDialogOpen = false">{{ t('common.cancel') }}</v-btn>
          <v-btn prepend-icon="mdi:content-save-outline" :loading="savingMaterialName" color="primary" @click="saveMaterialName">
            {{ t('admin.materials.add.material.name') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>
