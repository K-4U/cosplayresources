<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import type {Schema} from '../../../amplify/data/resource'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import MarkdownEditor from '../../components/ui/MarkdownEditor.vue'
import TagSelector from '../../components/ui/TagSelector.vue'
import {useData} from '../../composables/useData'
import {useToastStore} from '../../stores/toast'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const router = useRouter()

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: t('stores.addBreadcrumb'), disabled: true}
]

const tags = ref<Schema['Tag']['type'][]>([])
const name = ref('')
const url = ref('')
const description = ref('')
const selectedTagIds = ref<string[]>([])
const loading = ref(false)
const error = ref('')

async function fetchTags() {
  try {
    const {data} = await client.models.Tag.list({})
    tags.value = data
  } catch (err) {
    console.error(err)
  }
}

async function handleSubmit() {
  if (!name.value || !url.value) {
    error.value = t('stores.validationRequired')
    return
  }

  loading.value = true
  error.value = ''

  try {
    await client.models.Store.create({
      name: name.value,
      url: url.value,
      description: description.value,
      tagIds: selectedTagIds.value
    }, {authMode: 'userPool'})
    toast.success(t('stores.saveSuccess'))
    router.push('/stores')
  } catch (err: any) {
    console.error(err)
    error.value = err.message || t('stores.saveFailed')
    toast.error(error.value)
  } finally {
    loading.value = false
  }
}

onMounted(fetchTags)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row justify="center">
      <v-col cols="12" md="8">
        <v-card class="glass-card" elevation="0">
          <v-card-title class="text-h4 pa-6">{{ t('stores.addTitle') }}</v-card-title>
          <v-card-text>
            <v-form @submit.prevent="handleSubmit">
              <v-text-field
                v-model="name"
                :label="t('stores.fieldName')"
                variant="outlined"
                required
                class="mb-4"
              />

              <v-text-field
                v-model="url"
                :label="t('stores.fieldUrl')"
                placeholder="https://"
                variant="outlined"
                required
                class="mb-4"
              />

              <TagSelector
                  v-model="selectedTagIds"
                  :label="t('stores.fieldTags')"
                  :tags="tags"
                  class="mb-4"
              />

              <div class="mb-4">
                <div class="text-caption text-medium-emphasis mb-1 ml-1">{{ t('stores.fieldDescription') }}</div>
                <MarkdownEditor
                    v-model="description"
                    :disabled="loading"
                    :placeholder="t('stores.fieldDescription')"
                />
              </div>

              <v-alert v-if="error" class="mb-4" type="error" variant="tonal">{{ error }}</v-alert>

              <v-card-actions class="px-0">
                <v-btn class="text-none" color="error" size="large" to="/stores" variant="tonal">
                  {{ t('common.cancel') }}
                </v-btn>
                <v-spacer/>
                <v-btn :loading="loading" class="text-none font-weight-bold" color="primary" rounded="xl" size="large"
                       type="submit" variant="flat">
                  {{ t('stores.saveStore') }}
                </v-btn>
              </v-card-actions>
            </v-form>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
