<script lang="ts" setup>
definePage({
  meta: {
    action: 'admin',
    subject: 'Tip',
    adminCard: {
      icon: 'mdi:package-variant-closed',
      title: 'Materials',
      description: 'Manage the crafting materials reference database'
    }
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

const mappings = ref<Schema['MaterialMapping']['type'][]>([])
const storeTags = ref<Schema['StoreTag']['type'][]>([])
const unmappedMaterials = ref<string[]>([])
const loading = ref(false)
const saving = ref(false)
const deletingId = ref<string | null>(null)
const newMaterialName = ref('')
const newTagId = ref<string | null>(null)

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.materials.breadcrumb')},
])

const storeTagById = computed(() => storeTags.value.reduce<Record<string, Schema['StoreTag']['type']>>((acc, tag) => {
  acc[tag.id] = tag
  return acc
}, {}))

async function loadData() {
  loading.value = true
  try {
    // Paginate ALL MaterialMapping records to avoid missing mappings in cross-reference
    const allMappings: Schema['MaterialMapping']['type'][] = []
    let mappingToken: string | undefined = undefined
    do {
      const mappingResult: any = await client.models.MaterialMapping.list({limit: 100, nextToken: mappingToken} as any)
      allMappings.push(...(mappingResult.data ?? []))
      mappingToken = mappingResult.nextToken ?? undefined
    } while (mappingToken)

    const {data: storeTagData} = await client.models.StoreTag.list({})

    mappings.value = allMappings.sort((a, b) => a.materialName.localeCompare(b.materialName))
    storeTags.value = (storeTagData ?? []).slice().sort((a, b) => a.name.localeCompare(b.name))

    await loadUnmappedMaterials()
  } finally {
    loading.value = false
  }
}

async function loadUnmappedMaterials() {
  // Paginate through all tips, collect every unique material name
  const materialMap = new Map<string, string>() // lowercase → original casing
  let nextTipToken: string | undefined = undefined
  do {
    const tipResult: any = await client.models.Tip.list({limit: 100, nextToken: nextTipToken} as any)
    for (const tip of tipResult.data ?? []) {
      for (const m of (tip as any).requiredMaterials ?? []) {
        if (m?.trim()) {
          const lower = m.trim().toLowerCase()
          if (!materialMap.has(lower)) materialMap.set(lower, m.trim())
        }
      }
    }
    nextTipToken = tipResult.nextToken ?? undefined
  } while (nextTipToken)

  const mappedNames = new Set(mappings.value.map(m => m.materialName.toLowerCase()))
  unmappedMaterials.value = [...materialMap.entries()]
      .filter(([lower]) => !mappedNames.has(lower))
      .map(([, original]) => original)
      .sort()
}

function prefillMaterial(name: string) {
  newMaterialName.value = name
}

async function addMapping() {
  const materialName = newMaterialName.value.trim()
  if (!materialName) return

  saving.value = true
  try {
    await client.models.MaterialMapping.create({
      materialName,
      tagId: newTagId.value || undefined,
    }, {authMode: 'userPool'})

    toast.success(t('admin.materials.saveSuccess'))
    newMaterialName.value = ''
    newTagId.value = null
    await loadData()
  } catch (error) {
    console.error(error)
    toast.error(t('admin.materials.saveFailed'))
  } finally {
    saving.value = false
  }
}

async function deleteMapping(id: string) {
  deletingId.value = id
  try {
    await client.models.MaterialMapping.delete({id}, {authMode: 'userPool'})
    await loadData()
  } catch (error) {
    console.error(error)
    toast.error(t('admin.materials.saveFailed'))
  } finally {
    deletingId.value = null
  }
}

onMounted(loadData)
</script>

<template>
  <v-container class="py-8">
    <AppBreadcrumbs :items="breadcrumbs" class="mb-4"/>

    <div class="mb-6">
      <h1 class="text-headline-medium font-weight-bold mb-2">{{ t('admin.materials.title') }}</h1>
      <p class="text-body-large text-medium-emphasis">{{ t('admin.materials.description') }}</p>
    </div>

    <v-card class="tactile-card mb-6" elevation="0">
      <v-card-title>{{ t('admin.materials.addMapping') }}</v-card-title>
      <v-card-text>
        <v-row>
          <v-col cols="12" md="5">
            <v-text-field
                v-model="newMaterialName"
                :disabled="saving"
                :label="t('admin.materials.materialName')"
                hide-details
                variant="outlined"
                @keydown.enter.prevent="addMapping"
            />
          </v-col>
          <v-col cols="12" md="5">
            <v-autocomplete
                v-model="newTagId"
                :disabled="saving"
                :items="storeTags"
                :label="t('admin.materials.linkTag')"
                clearable
                hide-details
                item-title="name"
                item-value="id"
                variant="outlined"
            />
          </v-col>
          <v-col class="d-flex align-end" cols="12" md="2">
            <v-btn :loading="saving" block color="primary" @click="addMapping">
              {{ t('admin.materials.addMapping') }}
            </v-btn>
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <v-card v-if="unmappedMaterials.length > 0" class="tactile-card mb-6" elevation="0">
      <v-card-title>{{ t('admin.materials.unmapped') }}</v-card-title>
      <v-card-text>
        <p class="text-body-medium text-medium-emphasis mb-3">{{ t('admin.materials.unmappedDescription') }}</p>
        <div class="d-flex flex-wrap ga-2">
          <v-chip
              v-for="material in unmappedMaterials"
              :key="material"
              color="warning"
              variant="outlined"
              @click="prefillMaterial(material)"
          >
            {{ material }}
          </v-chip>
        </div>
      </v-card-text>
    </v-card>

    <v-card class="tactile-card" elevation="0">
      <v-card-title>{{ t('admin.materials.title') }}</v-card-title>
      <v-progress-linear v-if="loading" indeterminate/>
      <v-list v-else>
        <template v-if="mappings.length">
          <v-list-item v-for="mapping in mappings" :key="mapping.id">
            <v-list-item-title>{{ mapping.materialName }}</v-list-item-title>
            <v-list-item-subtitle>
              <v-chip v-if="mapping.tagId && storeTagById[mapping.tagId]"
                      :color="storeTagById[mapping.tagId].color ?? 'primary'" size="small" variant="tonal">
                {{ storeTagById[mapping.tagId].name }}
              </v-chip>
              <span v-else class="text-medium-emphasis">—</span>
            </v-list-item-subtitle>
            <template #append>
              <ConfirmDialog
                  :loading="deletingId === mapping.id"
                  :message="t('admin.materials.deleteConfirm')"
                  @confirm="deleteMapping(mapping.id)"
              >
                <template #activator="{ props }">
                  <v-btn
                      :loading="deletingId === mapping.id"
                      color="error"
                      icon="mdi:delete"
                      v-bind="props"
                      variant="text"
                  />
                </template>
              </ConfirmDialog>
            </template>
          </v-list-item>
        </template>
        <v-list-item v-else>
          <v-list-item-title>{{ t('admin.materials.noMappings') }}</v-list-item-title>
        </v-list-item>
      </v-list>
    </v-card>
  </v-container>
</template>
