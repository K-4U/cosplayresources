<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '../../../amplify/data/resource'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '../../components/ui/ConfirmDialog.vue'
import {useData} from '../../composables/useData'
import {useToastStore} from '../../stores/toast'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()

const tags = ref<Schema['StoreTag']['type'][]>([])
const newTagName = ref('')
const newTagColor = ref('#6366f1')
const loading = ref(false)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.content.breadcrumb'), disabled: true}
]

function slugify(value: string) {
  return value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
}

async function fetchTags() {
  loading.value = true

  try {
    const {data} = await client.models.StoreTag.list({})
    tags.value = data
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
    newTagColor.value = '#6366f1'
    toast.success(t('admin.content.addTagSuccess'))
    await fetchTags()
  } catch (err: any) {
    console.error('Add tag error:', err)
    toast.error(t('admin.content.addTagFailed') + ': ' + (err.message || ''))
  } finally {
    loading.value = false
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
    <v-row>
      <v-col cols="12">
        <h1 class="text-h4 mb-6">{{ t('admin.content.title') }}</h1>

        <v-row>
          <v-col cols="12" md="7">
            <v-card :loading="loading" class="glass-card" elevation="0">
              <v-card-title class="pa-4">{{ t('admin.content.tags') }}</v-card-title>
              <v-card-text>
                <v-row class="mb-4">
                  <v-col cols="12" md="6">
                    <v-text-field
                        v-model="newTagName"
                        :label="t('admin.content.newTag')"
                      variant="outlined"
                      density="compact"
                      hide-details
                    />
                  </v-col>
                  <v-col cols="12" md="4">
                    <v-text-field
                        v-model="newTagColor"
                        :label="t('admin.content.tagColor')"
                        density="compact"
                        hide-details
                        variant="outlined"
                    />
                  </v-col>
                  <v-col cols="12" md="2">
                    <v-btn block color="primary" rounded="lg" @click="addTag">
                      {{ t('admin.content.addTag') }}
                    </v-btn>
                  </v-col>
                </v-row>

                <v-list border rounded="lg">
                  <v-list-item v-for="tag in tags" :key="tag.id">
                    <template #prepend>
                      <v-chip :color="tag.color || 'primary'" size="small" variant="tonal">
                        {{ tag.name }}
                      </v-chip>
                    </template>
                    <v-list-item-title class="font-weight-medium">{{ tag.name }}</v-list-item-title>
                    <v-list-item-subtitle>{{ tag.slug }}</v-list-item-subtitle>
                    <template #append>
                      <ConfirmDialog :message="t('admin.content.deleteTagConfirm')" @confirm="deleteTag(tag.id)">
                        <template #activator="{props: dp}">
                          <v-btn color="error" icon="mdi:delete" v-bind="dp" variant="text"/>
                        </template>
                      </ConfirmDialog>
                    </template>
                  </v-list-item>
                </v-list>
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>
      </v-col>
    </v-row>
  </v-container>
</template>
