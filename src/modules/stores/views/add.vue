<script setup lang="ts">
definePage({meta: {action: 'create', subject: 'Store'}})
import {nextTick, onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import StoreEditorCard from '@/modules/stores/components/StoreEditorCard.vue'
import StoreUrlBar from '@/modules/stores/components/StoreUrlBar.vue'
import StoreUrlStep from '@/modules/stores/components/StoreUrlStep.vue'
import {normalizeStoreUrl, STORE_FORM_URL_STEP, useStoreForm} from '@/modules/stores/composables/useStoreForm'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'
import type {Schema} from '@amplify/data/resource'
import {useAuditLog} from '@/composables/useAuditLog'
import {captureHandledError} from '@/plugins/sentry'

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
const step = ref(STORE_FORM_URL_STEP)

const tags = ref<Schema['StoreTag']['type'][]>([])

const {
  url, name, description, faviconUrl, priceRange, tagIds, shippingTime, shipFrom, paymentMethods, customerServiceLanguages,
  errors, isSubmitting, validateUrl, handleSubmit, collectData,
} = useStoreForm(step)

// UI state
const fetchLoading = ref(false)
const urlUnreachable = ref(false)
const urlField = ref<InstanceType<typeof StoreUrlStep> | null>(null)

watch(url, () => {
  urlUnreachable.value = false
})

watch(step, async (value) => {
  if (value !== STORE_FORM_URL_STEP) return
  await nextTick()
  urlField.value?.focus()
}, {immediate: true})

async function fetchTags() {
  try {
    const {data} = await client.models.StoreTag.list({})
    tags.value = data
  } catch (err) {
    captureHandledError(err, { context: 'StoreAdd.fetchTags' })
    console.error(err)
  }
}

async function fetchMetadata() {
  const {valid} = await validateUrl()
  if (!valid) return

  url.value = normalizeStoreUrl(url.value)
  urlUnreachable.value = false
  fetchLoading.value = true

  try {
    const {data} = await client.queries.fetchUrlMetadata({url: url.value}, {authMode: 'userPool'})

    if (!data || (!data.title && !data.description)) {
      // Lambda couldn't reach the site — null response or no metadata retrieved
      urlUnreachable.value = true
      return
    }

    if (data.title) name.value = data.title
    if (data.description) description.value = data.description
    if (data.faviconUrl) faviconUrl.value = data.faviconUrl
    step.value = 2
  } catch (err) {
    captureHandledError(err, { context: 'StoreAdd.fetchMetadata' })
    console.error('Metadata fetch failed:', err)
    urlUnreachable.value = true
  } finally {
    fetchLoading.value = false
  }
}

function continueWithoutMetadata() {
  urlUnreachable.value = false
  step.value = 2
}

const submit = handleSubmit(async () => {
  try {
    const {data: newStore} = await client.models.Store.create(collectData(), {authMode: 'userPool'})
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
    await router.push(newStore ? `/stores/${newStore.id}` : '/stores')
  } catch (err: any) {
    captureHandledError(err, { context: 'StoreAdd.submit' })
    console.error(err)
    toast.error(err.message || t('stores.saveFailed'))
  }
})

onMounted(fetchTags)
</script>

<template>
  <v-container class="py-8">
    <!-- Breadcrumbs on the left, back button on the right -->
    <div class="mb-8 flex items-center justify-between gap-3 max-md:justify-start">
      <AppBreadcrumbs :items="breadcrumbs" class="min-w-0 max-md:hidden" flush/>
      <v-btn class="shrink-0" prepend-icon="mdi:arrow-left" to="/stores">
        {{ t('stores.backToStores') }}
      </v-btn>
    </div>

    <!-- Step 1: the address, with Gale alongside on desktop -->
    <template v-if="step === STORE_FORM_URL_STEP">
      <h1 class="m-0 mb-6 text-3xl leading-tight font-bold break-words md:text-4xl">{{ t('stores.addTitle') }}</h1>
      <v-row align="stretch">
        <v-col cols="12" lg="8">
          <StoreUrlStep
              ref="urlField"
              v-model:url="url"
              :error="errors.url"
              :loading="fetchLoading"
              :unreachable="urlUnreachable"
              @continue="continueWithoutMetadata"
              @lookup="fetchMetadata"
          />
        </v-col>
        <v-col class="hidden lg:flex items-end justify-center p-0" cols="4">
          <img :alt="t('common.galeAlt')" class="max-h-[70vh] w-full object-contain object-bottom" src="/gale.png"/>
        </v-col>
      </v-row>
    </template>

    <!-- Step 2: the full editor -->
    <StoreEditorCard
        v-else
        v-model:customer-service-languages="customerServiceLanguages"
        v-model:description="description"
        v-model:name="name"
        v-model:payment-methods="paymentMethods"
        v-model:price-range="priceRange"
        v-model:ship-from="shipFrom"
        v-model:shipping-time="shippingTime"
        v-model:tag-ids="tagIds"
        v-model:tags="tags"
        :card-title="t('stores.addTitle')"
        :disabled="isSubmitting"
        :errors="errors"
        @submit="submit"
    >
      <template #url>
        <StoreUrlBar :favicon-url="faviconUrl" :name="name" :url="url">
          <v-btn
              :title="t('stores.changeUrl')"
              color="medium-emphasis"
              density="compact"
              icon="mdi:pencil"
              size="x-small"
              variant="text"
              @click="step = STORE_FORM_URL_STEP"
          />
        </StoreUrlBar>
      </template>

      <template #cancel>
        <v-btn :aria-label="t('common.cancel')" icon="mdi:close" size="default" to="/stores"></v-btn>
      </template>

      <template #actions>
        <v-btn :loading="isSubmitting" color="primary" prepend-icon="mdi:store-plus" @click="submit">
          {{ t('stores.saveStore') }}
        </v-btn>
      </template>
    </StoreEditorCard>
  </v-container>
</template>
