<script lang="ts" setup>
definePage({meta: {titleKey: 'pageTitles.store.edit', action: 'update', subject: 'Store'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {useBackNavigation} from '@/composables/useBackNavigation'
import {useData} from '@/composables/useData'
import DraftActions from '@/drafts/components/DraftActions.vue'
import DraftLeaveDialog from '@/drafts/components/DraftLeaveDialog.vue'
import DraftNotice from '@/drafts/components/DraftNotice.vue'
import {useDraftPageActions} from '@/drafts/useDraftPageActions'
import StoreDraftConflictNotice from '@/modules/stores/components/StoreDraftConflictNotice.vue'
import StoreEditorCard from '@/modules/stores/components/StoreEditorCard.vue'
import StoreStatusBanner from '@/modules/stores/components/StoreStatusBanner.vue'
import {STORE_UNPUBLISH_REASONS} from '@/modules/stores/storeOptions'
import {useStoreEditor} from '@/modules/stores/composables/useStoreEditor'
import {useAuth} from '@/modules/users/composables/useAuth'
import {captureHandledError} from '@/plugins/sentry'
import {showCanonicalSlug, findBySlugParam, storePath} from '@/utils/slugRoute'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()
const route = useRoute()
const router = useRouter()
const {user, checkStatus} = useAuth()
const slugParam = String((route.params as { slug?: string }).slug ?? '')
const storePathBase = ref(`/stores/${encodeURIComponent(slugParam)}`)
const fromAdmin = (route.query.from as string) === 'admin'

const {
  entity, session, url, name, description, priceRange, tagIds, shippingTime, shipFrom, paymentMethods, customerServiceLanguages,
  errors, publishing, savingDraft, shops, locationBusy, locationError, addLocation, removeLocation, open, publish, saveDraft, unpublish, discardChanges,
} = useStoreEditor()

/**
 * A moderator taking somebody else's store offline says why (the owner sees it in a banner). The owner never gives a reason,
 * and a moderator editing their own store does not either (the Lambda decides the same way).
 */
const needsUnpublishReason = computed(() => can('review', 'Feedback') && entity.ownerId.value !== user.value?.userId)

/** Only what the offline banner reads: the editor says why the store is offline, never "closed" (that is for the store page). */
const offlineNotice = computed(() => {
  const live = entity.live.value
  return live ? {published: live.published, unpublishedReason: live.unpublishedReason, unpublishedNote: live.unpublishedNote, duplicateOfStoreId: live.duplicateOfStoreId} : null
})

// A store that was never published has no detail page yet, so "back" falls back to the list.
const {goBack: cancelEdit} = useBackNavigation(() => fromAdmin ? '/admin/stores' : !entity.neverPublished.value ? storePathBase.value : '/stores')

const tags = ref<Schema['StoreTag']['type'][]>([])
const pageLoading = ref(true)
const storeSubject = (value: { owner?: string | null }) => subject('Store', value) as any

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  !entity.neverPublished.value
      ? {title: name.value || entity.title.value || '...', to: storePathBase.value}
      : {title: name.value || entity.title.value || '...', disabled: true},
  {title: t('stores.edit.breadcrumb'), disabled: true},
])

/** First publish lands on the new store; later publishes go back to where the editor came from. */
const afterPublish = (id: string, created: boolean) => created ? router.push(storePath({id, slug: entity.live.value?.slug})) : cancelEdit()

// Ctrl/Cmd+S saves and stays; `P` publishes (after a question); the same as the buttons, in the actions dialog too.
const {requestPublish, canPublish, publishing: publishPending} = useDraftPageActions({
  session,
  saveDraft: () => saveDraft(),
  publish: () => publish(afterPublish),
  unpublish,
  unpublishNeedsReason: () => needsUnpublishReason.value,
  discard: discardChanges,
  back: cancelEdit,
})

async function loadPage() {
  pageLoading.value = true
  try {
    await checkStatus({background: true})

    // The draft, when there is one, opens by default: editing never starts from a stale published version.
    const found = await findBySlugParam<{ id: string; slug?: string | null }>(client, 'Store', slugParam)
    if (found) {
      storePathBase.value = storePath(found)
      showCanonicalSlug(route, found)
    }
    const [result, {data: tagData}] = await Promise.all([open(found?.id ?? slugParam), client.models.StoreTag.list({filter: {deletedAt: {attributeExists: false}}})])

    if (result === 'notFound') {
      await router.replace('/stores')
      return
    }

    if (!can('update', storeSubject({owner: entity.ownerId.value}))) {
      await router.replace('/403')
      return
    }

    tags.value = tagData
  } catch (error) {
    captureHandledError(error, {context: 'StoreEdit.load'})
    console.error('Failed to load store:', error)
    await router.replace('/stores')
  } finally {
    pageLoading.value = false
  }
}

onMounted(loadPage)
</script>

<template>
  <v-container class="py-8">
    <!-- Breadcrumbs on the left, back button on the right -->
    <div class="mb-8 flex items-center justify-between gap-3 max-md:justify-start">
      <AppBreadcrumbs :items="breadcrumbs" class="min-w-0 max-md:hidden" flush/>
      <v-btn class="shrink-0" prepend-icon="mdi:arrow-left" @click="cancelEdit">
        {{ t('common.back') }}
      </v-btn>
    </div>

    <template v-if="!pageLoading">
      <StoreStatusBanner v-if="offlineNotice" :can-manage="true" :store="offlineNotice"/>
      <DraftNotice :session="session" :view-path="storePathBase" @discard="discardChanges"/>
      <StoreDraftConflictNotice :fields="entity.conflictFields.value"/>

      <StoreEditorCard
          v-model:customer-service-languages="customerServiceLanguages"
          v-model:description="description"
          v-model:name="name"
          v-model:payment-methods="paymentMethods"
          v-model:price-range="priceRange"
          v-model:ship-from="shipFrom"
          v-model:shipping-time="shippingTime"
          v-model:tag-ids="tagIds"
          v-model:tags="tags"
          :card-title="t('stores.edit.title')"
          :disabled="publishing"
          :errors="errors"
          :has-url="!!url.trim()"
          :location-busy="locationBusy"
          :location-error="locationError"
          :locations="shops.locations.value"
          :session="session"
          :unpublish-reasons="needsUnpublishReason ? STORE_UNPUBLISH_REASONS : undefined"
          @add-location="addLocation"
          @discard="discardChanges"
          @submit="publish(afterPublish)"
          @remove-location="removeLocation"
          @unpublish="unpublish($event)"
      >
        <template #url>
          <v-text-field
              v-model="url"
              :label="t('stores.field.url')"
              :placeholder="t('stores.url.placeholder')"
              class="mb-4"
              hide-details="auto"
              prepend-inner-icon="mdi:web"
              variant="outlined"
          />
        </template>

        <template #actions>
          <DraftActions
              :can-publish="canPublish"
              :publishing="publishPending"
              :saving-draft="savingDraft"
              :session="session"
              @publish="requestPublish"
              @save-draft="saveDraft({navigate: cancelEdit})"
          />
        </template>
      </StoreEditorCard>
    </template>

    <div v-else class="flex justify-center py-12">
      <v-progress-circular color="primary" indeterminate size="48"/>
    </div>

    <DraftLeaveDialog :session="session"/>
  </v-container>
</template>
