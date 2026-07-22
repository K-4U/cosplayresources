<script lang="ts" setup>
definePage({
  meta: {
    action: 'admin',
    subject: 'Tip',
    adminCard: {icon: 'mdi:tag-multiple', title: 'Store Tags', description: 'Manage tags used to categorise stores'}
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

const tags = ref<Schema['StoreTag']['type'][]>([])
const newTagName = ref('')
const newTagColor = ref(randomColor())
const loading = ref(false)

const editingId = ref<string | null>(null)
const editName = ref('')
const editColor = ref('')

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.tags.title'), disabled: true}
]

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

async function fetchTags() {
  loading.value = true
  try {
    const {data} = await client.models.StoreTag.list({})
    tags.value = [...data].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
  } catch (err) {
    console.error('Fetch tags error:', err)
  } finally {
    loading.value = false
  }
}

async function addTag() {
  if (!newTagName.value.trim()) return
  loading.value = true
  try {
    await client.models.StoreTag.create({
      name: newTagName.value.trim(),
      slug: slugify(newTagName.value),
      color: newTagColor.value || undefined
    }, {authMode: 'userPool'})
    newTagName.value = ''
    newTagColor.value = randomColor()
    toast.success(t('admin.content.addTagSuccess'))
    await fetchTags()
  } catch (err: any) {
    console.error('Add tag error:', err)
    toast.error(t('admin.content.addTagFailed') + ': ' + (err.message || ''))
  } finally {
    loading.value = false
  }
}

function startEdit(tag: Schema['StoreTag']['type']) {
  editingId.value = tag.id
  editName.value = tag.name ?? ''
  editColor.value = tag.color ?? randomColor()
}

function cancelEdit() {
  editingId.value = null
}

async function saveEdit(tag: Schema['StoreTag']['type']) {
  if (!editName.value.trim()) return
  try {
    await client.models.StoreTag.update({
      id: tag.id,
      name: editName.value.trim(),
      slug: slugify(editName.value),
      color: editColor.value
    }, {authMode: 'userPool'})
    toast.success(t('admin.content.addTagSuccess'))
    editingId.value = null
    await fetchTags()
  } catch (err: any) {
    console.error('Update tag error:', err)
    toast.error(t('admin.content.addTagFailed') + ': ' + (err.message || ''))
  }
}

async function deleteTag(id: string) {
  try {
    await client.models.StoreTag.delete({id}, {authMode: 'userPool'})
    toast.success(t('admin.content.deleteTagSuccess'))
    await fetchTags()
  } catch (err: any) {
    console.error('Delete tag error:', err)
    toast.error(t('admin.content.deleteTagFailed') + ': ' + (err.message || ''))
  }
}

onMounted(fetchTags)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-headline-medium mb-6">{{ t('admin.tags.title') }}</h1>

    <v-card :loading="loading" class="tactile-card" elevation="0" max-width="700">
      <v-card-title class="pa-4">{{ t('admin.content.tags') }}</v-card-title>
      <v-card-text>
        <!-- Add new tag row -->
        <v-row align="center" class="mb-4">
          <v-col cols="12" sm="6">
            <v-text-field
                v-model="newTagName"
                :label="t('admin.content.newTag')"
                density="compact"
                hide-details
                variant="outlined"
                @keyup.enter="addTag"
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

        <!-- Tag list -->
        <v-list border rounded="lg">
          <template v-for="tag in tags" :key="tag.id">
            <!-- View row -->
            <v-list-item v-if="editingId !== tag.id" class="py-2">
              <template #prepend>
                <v-chip :color="tag.color || 'primary'" class="mr-3" size="small" variant="tonal">
                  {{ tag.name }}
                </v-chip>
              </template>
              <v-list-item-subtitle class="text-body-small">{{ tag.slug }}</v-list-item-subtitle>
              <template #append>
                <v-btn color="primary" icon="mdi:pencil" variant="text" @click="startEdit(tag)"/>
                <ConfirmDialog :message="t('admin.content.deleteTagConfirm')" @confirm="deleteTag(tag.id)">
                  <template #activator="{props: dp}">
                    <v-btn color="error" icon="mdi:delete" v-bind="dp" variant="text"/>
                  </template>
                </ConfirmDialog>
              </template>
            </v-list-item>

            <!-- Edit row -->
            <v-list-item v-else class="py-3">
              <v-row align="center" class="ga-2" no-gutters>
                <v-col cols="12" sm="5">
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
