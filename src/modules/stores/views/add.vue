<script setup lang="ts">
definePage({meta: {titleKey: 'pageTitles.store.add', action: 'create', subject: 'Store'}})
import {nextTick, onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import LeaveWithoutSavingDialog from '@/components/ui/LeaveWithoutSavingDialog.vue'
import {useUnsavedChangesGuard} from '@/composables/useUnsavedChangesGuard'
import DraftActions from '@/drafts/components/DraftActions.vue'
import {useDraftAddressSync} from '@/drafts/useDraftActions'
import DraftLeaveDialog from '@/drafts/components/DraftLeaveDialog.vue'
import {useDraftPageActions} from '@/drafts/useDraftPageActions'
import StoreEditorCard from '@/modules/stores/components/StoreEditorCard.vue'
import StoreUrlBar from '@/modules/stores/components/StoreUrlBar.vue'
import StoreUrlStep from '@/modules/stores/components/StoreUrlStep.vue'
import {normalizeStoreUrl, STORE_FORM_URL_STEP} from '@/modules/stores/composables/useStoreForm'
import {useStoreEditor} from '@/modules/stores/composables/useStoreEditor'
import {useData} from '@/composables/useData'
import type {Schema} from '@amplify/data/resource'
import {storePath} from '@/utils/slugRoute'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const client = useData()
const router = useRouter()

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: t('stores.add.breadcrumb'), disabled: true}
]

// Step tracking
const step = ref(STORE_FORM_URL_STEP)

const tags = ref<Schema['StoreTag']['type'][]>([])

const {
  entity, session, url, name, description, faviconUrl, priceRange, tagIds, shippingTime, shipFrom, paymentMethods, customerServiceLanguages,
  errors, publishing, savingDraft, shops, locationBusy, locationError, addLocation, removeLocation, validateUrl, open, publish, saveDraft, unpublish, discardChanges,
} = useStoreEditor(step)

// A new store starts as an empty draft; it is only written to the backend once there is something to keep.
void open(null)

// A refresh after the first autosave lands on the edit page (which opens the draft), not on a blank add page.
useDraftAddressSync(session, '/stores/add', (id, slug) => `/stores/${slug || id}/edit`)

// The address step saves nothing yet: leaving it with an address typed (and no draft behind it) loses that address.
const {leaveDialogOpen, stay: stayOnUrlStep, leave: leaveUrlStep} = useUnsavedChangesGuard(
    () => step.value === STORE_FORM_URL_STEP && !entity.hasDraftRow.value && !!url.value.trim(),
)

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
    const {data} = await client.models.StoreTag.list({filter: {deletedAt: {attributeExists: false}}})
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
    const {data} = await client.queries.fetchUrlMetadata({url: url.value})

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

/** The side door: a shop with no website goes straight to the details, with its shop address as the way to find it. */
function addWithoutWebsite() {
  url.value = ''
  urlUnreachable.value = false
  step.value = 2
}

function continueWithoutMetadata() {
  urlUnreachable.value = false
  step.value = 2
}

/** A new store lands on its page once published. */
const afterPublish = (id: string) => router.push(storePath({id, slug: entity.live.value?.slug}))

// The editor's actions; none on the address step (nothing is in the draft yet).
const {requestPublish, canPublish, publishing: publishPending} = useDraftPageActions({
  session,
  saveDraft: () => saveDraft(),
  publish: () => publish(afterPublish),
  unpublish,
  discard: discardChanges,
  back: () => router.push('/stores'),
  available: () => step.value !== STORE_FORM_URL_STEP,
})

onMounted(fetchTags)
</script>

<template>
  <v-container class="py-8">
    <!-- Breadcrumbs on the left, back button on the right -->
    <div class="mb-8 flex items-center justify-between gap-3 max-md:justify-start">
      <AppBreadcrumbs :items="breadcrumbs" class="min-w-0 max-md:hidden" flush/>
      <v-btn class="shrink-0" prepend-icon="mdi:arrow-left" to="/stores">
        {{ t('stores.back.to.stores') }}
      </v-btn>
    </div>

    <!-- Step 1: the address, with Gale alongside on desktop -->
    <template v-if="step === STORE_FORM_URL_STEP">
      <h1 class="m-0 mb-6 text-3xl leading-tight font-bold break-words md:text-4xl">{{ t('stores.add.title') }}</h1>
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
              @no-website="addWithoutWebsite"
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
        :card-title="t('stores.add.title')"
        :disabled="publishing"
        :errors="errors"
        :has-url="!!url.trim()"
        :location-busy="locationBusy"
        :location-error="locationError"
        :locations="shops.locations.value"
        :session="session"
        @add-location="addLocation"
        @discard="discardChanges"
        @submit="publish(afterPublish)"
        @remove-location="removeLocation"
        @unpublish="unpublish"
    >
      <template #url>
        <p v-if="!url.trim()" class="m-0 mb-4 flex flex-wrap items-center gap-2 text-sm text-medium-emphasis">
          <v-icon size="18">mdi:storefront-outline</v-icon>
          {{ t('stores.no.website.yet') }}
          <v-btn size="x-small" variant="text" prepend-icon="mdi:web" @click="step = STORE_FORM_URL_STEP">{{ t('stores.add.website') }}</v-btn>
        </p>
        <StoreUrlBar v-else :favicon-url="faviconUrl" :name="name" :url="url">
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

      <template #actions>
        <DraftActions
            :can-publish="canPublish"
            :publishing="publishPending"
            :saving-draft="savingDraft"
            :session="session"
            @publish="requestPublish"
            @save-draft="saveDraft()"
        />
      </template>
    </StoreEditorCard>

    <DraftLeaveDialog :session="session"/>
    <LeaveWithoutSavingDialog
        v-model="leaveDialogOpen"
        :leave-label="t('stores.leave.leave')"
        :stay-label="t('stores.leave.stay')"
        :text="t('stores.leave.text')"
        :title="t('stores.leave.title')"
        @leave="leaveUrlStep"
        @stay="stayOnUrlStep"
    />
  </v-container>
</template>
