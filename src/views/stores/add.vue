<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import MarkdownEditor from '../../components/ui/MarkdownEditor.vue'
import TagSelector from '../../components/ui/TagSelector.vue'
import {useData} from '../../composables/useData'
import {useToastStore} from '../../stores/toast'
import type {Schema} from '../../../amplify/data/resource'
import {useAuditLog} from '../../composables/useAuditLog'

const {t} = useI18n()
const client = useData()
const audit = useAuditLog()
const toast = useToastStore()
const router = useRouter()

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: t('stores.addBreadcrumb'), disabled: true}
]

// Step tracking
const step = ref(1)

// Tags list
const tags = ref<Schema['StoreTag']['type'][]>([])

// Form fields
const url = ref('')
const name = ref('')
const description = ref('')
const faviconUrl = ref('')
const selectedTagIds = ref<string[]>([])

// UI state
const fetchLoading = ref(false)
const submitLoading = ref(false)
const urlError = ref('')
const submitError = ref('')

async function fetchTags() {
  try {
    const {data} = await client.models.StoreTag.list({})
    tags.value = data
  } catch (err) {
    console.error(err)
  }
}

async function fetchMetadata() {
  if (!url.value) {
    urlError.value = t('stores.urlRequired')
    return
  }
  // Prepend https:// if missing protocol
  let targetUrl = url.value.trim()
  if (!/^https?:\/\//i.test(targetUrl)) {
    targetUrl = `https://${targetUrl}`
    url.value = targetUrl
  }
  try {
    new URL(targetUrl)
  } catch {
    urlError.value = t('stores.urlInvalid')
    return
  }

  urlError.value = ''
  fetchLoading.value = true

  try {
    const {data} = await client.queries.fetchUrlMetadata({url: targetUrl}, {authMode: 'userPool'})
    if (data) {
      if (data.title) name.value = data.title
      if (data.description) description.value = data.description
      if (data.faviconUrl) faviconUrl.value = data.faviconUrl
    }
    step.value = 2
  } catch (err) {
    console.error('Metadata fetch failed:', err)
    // Still advance — user can fill in details manually
    toast.error(t('stores.metadataFetchFailed'))
    step.value = 2
  } finally {
    fetchLoading.value = false
  }
}

async function handleSubmit() {
  if (!name.value) {
    submitError.value = t('stores.validationRequired')
    return
  }

  submitLoading.value = true
  submitError.value = ''

  try {
    const {data: newStore} = await client.models.Store.create({
      name: name.value,
      url: url.value,
      description: description.value,
      faviconUrl: faviconUrl.value || undefined,
      tagIds: selectedTagIds.value,
    }, {authMode: 'userPool'})
    if (newStore) {
      await audit.log({
        entityType: 'Store',
        entityId: newStore.id,
        entityLabel: newStore.name,
        action: 'create',
        newValue: JSON.stringify({name: newStore.name, url: newStore.url})
      })
    }
    toast.success(t('stores.saveSuccess'))
    router.push('/stores')
  } catch (err: any) {
    console.error(err)
    submitError.value = err.message || t('stores.saveFailed')
    toast.error(submitError.value)
  } finally {
    submitLoading.value = false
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
          <v-card-title class="text-h4 pa-6 pb-2">{{ t('stores.addTitle') }}</v-card-title>

          <v-stepper
              v-model="step"
              :items="[t('stores.stepUrl'), t('stores.stepDetails')]"
              elevation="0"
              class="bg-transparent"
              hide-actions
              flat
          >
            <template #item.1>
              <!-- Step 1: URL entry -->
              <div class="pa-4 pa-md-6">
                <p class="text-body-2 text-medium-emphasis mb-6">
                  {{ t('stores.stepUrlHint') }}
                </p>
                <v-text-field
                    v-model="url"
                    :label="t('stores.fieldUrl')"
                    :error-messages="urlError"
                    placeholder="https://example.com"
                    variant="outlined"
                    prepend-inner-icon="mdi:web"
                    clearable
                    autofocus
                    class="mb-2"
                    @keydown.enter="fetchMetadata"
                />
                <div class="d-flex gap-3 justify-end mt-2">
                  <v-btn
                      class="text-none"
                      color="error"
                      size="large"
                      to="/stores"
                      variant="tonal"
                  >
                    {{ t('common.cancel') }}
                  </v-btn>
                  <v-btn
                      :loading="fetchLoading"
                      class="text-none font-weight-bold"
                      color="primary"
                      rounded="xl"
                      size="large"
                      variant="flat"
                      prepend-icon="mdi:magnify"
                      @click="fetchMetadata"
                  >
                    {{ t('stores.fetchInfo') }}
                  </v-btn>
                </div>
              </div>
            </template>

            <template #item.2>
              <!-- Step 2: Review & submit -->
              <div class="pa-4 pa-md-6">
                <!-- URL + favicon preview bar -->
                <div class="d-flex align-center gap-3 mb-6 pa-3 rounded-lg url-preview-bar">
                  <img
                      v-if="faviconUrl"
                      :src="faviconUrl"
                      :alt="name"
                      class="favicon-img"
                      @error="($event.target as HTMLImageElement).style.display = 'none'"
                  />
                  <v-icon v-else color="primary" size="18">mdi:web</v-icon>
                  <span class="text-body-2 text-medium-emphasis text-truncate">{{ url }}</span>
                  <v-btn
                      density="compact"
                      icon="mdi:pencil"
                      size="x-small"
                      variant="text"
                      color="medium-emphasis"
                      :title="t('stores.changeUrl')"
                      @click="step = 1"
                  />
                </div>

                <v-text-field
                    v-model="name"
                    :label="t('stores.fieldName')"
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
                      :disabled="submitLoading"
                      :placeholder="t('stores.fieldDescriptionHint')"
                  />
                </div>

                <v-alert v-if="submitError" class="mb-4" type="error" variant="tonal">{{ submitError }}</v-alert>

                <div class="d-flex gap-3 justify-space-between mt-2">
                  <v-btn
                      class="text-none"
                      color="medium-emphasis"
                      size="large"
                      variant="tonal"
                      prepend-icon="mdi:arrow-left"
                      @click="step = 1"
                  >
                    {{ t('common.back') }}
                  </v-btn>
                  <v-btn
                      :loading="submitLoading"
                      class="text-none font-weight-bold"
                      color="primary"
                      rounded="xl"
                      size="large"
                      variant="flat"
                      prepend-icon="mdi:store-plus"
                      @click="handleSubmit"
                  >
                    {{ t('stores.saveStore') }}
                  </v-btn>
                </div>
              </div>
            </template>
          </v-stepper>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>

<style scoped>
.url-preview-bar {
  background: rgba(var(--v-theme-primary), 0.06);
  border: 1px solid rgba(var(--v-theme-primary), 0.12);
}

.favicon-img {
  width: 18px;
  height: 18px;
  object-fit: contain;
  flex-shrink: 0;
  border-radius: 2px;
}
</style>

