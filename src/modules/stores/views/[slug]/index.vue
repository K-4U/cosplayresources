<script setup lang="ts">
definePage({meta: {titleKey: 'pageTitles.store.title', action: 'read', subject: 'Store'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref, watch} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'
import {useBackNavigation} from '@/composables/useBackNavigation'
import {useData} from '@/composables/useData'
import {useRecordItemView} from '@/modules/metrics/composables/useRecordItemView'
import {useI18n} from 'vue-i18n'
import {useProfileCache} from '@/composables/useProfileCache'
import {storeDomain} from '@/modules/stores/utils/storeDomain'
import StoreAlternativesCard from '@/modules/stores/components/StoreAlternativesCard.vue'
import FeedbackMyCard from '@/modules/feedback/components/FeedbackMyCard.vue'
import FeedbackOpenCard from '@/modules/feedback/components/FeedbackOpenCard.vue'
import FeedbackReportDialog from '@/modules/feedback/components/FeedbackReportDialog.vue'
import FeedbackSignInDialog from '@/modules/feedback/components/FeedbackSignInDialog.vue'
import FeedbackSuggestEditDialog from '@/modules/feedback/components/FeedbackSuggestEditDialog.vue'
import {useFeedbackAccess} from '@/modules/feedback/composables/useFeedbackAccess'
import {useFeedbackDialog} from '@/modules/feedback/composables/useFeedbackDialog'
import {useFeedbackSubmit} from '@/modules/feedback/composables/useFeedbackSubmit'
import {useTargetFeedback} from '@/modules/feedback/composables/useTargetFeedback'
import StoreLocationsCard from '@/modules/stores/components/StoreLocationsCard.vue'
import {useStoreLocations} from '@/modules/stores/composables/useStoreLocations'
import StoreMaterialChips from '@/modules/stores/components/StoreMaterialChips.vue'
import StorePassportCard from '@/modules/stores/components/StorePassportCard.vue'
import StoreRecommendButtons from '@/modules/stores/components/StoreRecommendButtons.vue'
import StoreRelatedTipsCard from '@/modules/stores/components/StoreRelatedTipsCard.vue'
import StoreStatusBanner from '@/modules/stores/components/StoreStatusBanner.vue'
import StoreWebsitePreview from '@/modules/stores/components/StoreWebsitePreview.vue'
import StoreScreenshotRemoveDialog from '@/modules/stores/components/StoreScreenshotRemoveDialog.vue'
import StoreScreenshotRemovedNotice from '@/modules/stores/components/StoreScreenshotRemovedNotice.vue'
import {useStoreScreenshotRemoval} from '@/modules/stores/composables/storeScreenshotRemoval'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import NotFoundPage from '@/components/ui/NotFoundPage.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'
import WashiTape from '@/components/ui/WashiTape.vue'
import CommentSection from '@/modules/comments/components/CommentSection.vue'
import {changeOwnVote, loadAllVotes} from '@/modules/comments/votes'
import {useActionConfirm} from '@/composables/useActionConfirm'
import {usePageActions} from '@/composables/usePageActions'
import {usePageTitle} from '@/composables/usePageTitle'
import StoreFavouriteButton from '@/modules/stores/components/StoreFavouriteButton.vue'
import ContributorCard from '@/modules/users/components/ContributorCard.vue'
import BottomSheetMenu from '@/components/ui/BottomSheetMenu.vue'
import {captureHandledError, trackEvent} from '@/plugins/sentry'
import DraftBanner from '@/drafts/components/DraftBanner.vue'
import {useDraftDeps} from '@/drafts/useDraftDeps'
import {formatDate} from '@/utils/dateFormat'
import {showCanonicalSlug, findBySlugParam, storePath} from '@/utils/slugRoute'
import {applyDraftPreview, DRAFT_PREVIEW_QUERY, loadDraftPreview} from '@/drafts/loadDraftPreview'
import {STORE_DRAFT_TYPE} from '@/modules/stores/drafts/storeDraftType'
import {isPublished} from '@/drafts/published'
import {useStoreReopen} from '@/modules/stores/composables/storeOffline'
import {STORES_MODULE_KEY} from '@/modules/stores'
import type {SuggestibleField} from '@/modules/stores/storeOptions'
import {isClosedStore} from '@/modules/stores/utils/storeClosed'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()
const recordItemView = useRecordItemView()
let viewRecorded = false
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {goBack, backLabelKey} = useBackNavigation('/stores', 'stores.back.to.stores')
const draftDeps = useDraftDeps()
const {user, checkStatus} = useAuth()
const slugParam = (route.params as any).slug as string

const store = ref<Schema['Store']['type'] | null>(null)
const storeId = computed(() => store.value?.id ?? slugParam)
usePageTitle(() => store.value?.name)
const storeOwnerId = computed(() => store.value?.owner ?? null)
const {profile: storeOwnerProfile} = useProfileCache(storeOwnerId)
const storeTags = ref<Schema['StoreTag']['type'][]>([])
/** Every store tag: a suggested tag change picks from them and a diff names them. */
const allTags = ref<Schema['StoreTag']['type'][]>([])
const tagCategories = ref<Schema['StoreTagCategory']['type'][]>([])
const votes = ref<Schema['Vote']['type'][]>([])
const myVote = computed(() => votes.value.find(vote => vote.owner === user.value?.userId) ?? null)
const voteVersion = ref(0)
const voting = ref(false)
const loading = ref(true)

const breadcrumbs = ref([
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: '...', disabled: true}
])

const storeSubject = (value: NonNullable<typeof store.value>) => subject('Store', value) as any
const domain = computed(() => storeDomain(store.value?.url))

let voteRequest = 0
async function loadStoreVotes() {
  const request = ++voteRequest
  const all = await loadAllVotes(nextToken => client.models.Vote.listVoteByStoreId({storeId: storeId.value}, {nextToken, authMode: 'apiKey'}))
  if (request === voteRequest) votes.value = all
  return all
}

/** `afterChange`: a decision or a reopen changed the store; read it again without the spinner (the cards and dialogs stay put). */
async function fetchData({afterChange = false}: { afterChange?: boolean } = {}) {
  if (!afterChange) loading.value = true
  try {
    // Permissions must be known before anything below asks "may this person edit?" (the draft banner and preview do).
    await checkStatus({background: true})
    store.value = await findBySlugParam<Schema['Store']['type']>(client, 'Store', slugParam)
    if (store.value) showCanonicalSlug(route, store.value)

    // `?draft=1`: editors see the store as it will be once the draft is published (or a never-published draft at all).
    if (DRAFT_PREVIEW_QUERY in route.query && user.value) {
      const preview = await loadDraftPreview(client, STORE_DRAFT_TYPE, storeId.value)
      if (preview && can('update', subject('Store', {owner: store.value?.owner ?? preview.owner}) as any)) {
        store.value = applyDraftPreview(store.value, storeId.value, preview)
      }
    }

    // A store taken offline is only for those who may edit it; everyone else gets the not-found page.
    if (store.value && !isPublished(store.value) && !can('update', storeSubject(store.value))) {
      store.value = null
      return
    }

    if (store.value && !viewRecorded && !(DRAFT_PREVIEW_QUERY in route.query) && isPublished(store.value)) {
      viewRecorded = true
      recordItemView('Store', store.value.id)
    }
    if (store.value) trackEvent('item_viewed', {entity: 'Store', preview: DRAFT_PREVIEW_QUERY in route.query, published: isPublished(store.value)})
    if (store.value?.name) breadcrumbs.value[2].title = store.value.name

    // Fetch the materials (tags) this store sells
    if (!afterChange) {
      const [{data: tags}, {data: categories}] = await Promise.all([
        client.models.StoreTag.list({filter: {deletedAt: {attributeExists: false}}}),
        client.models.StoreTagCategory.list({filter: {deletedAt: {attributeExists: false}}}),
      ])
      allTags.value = tags
      tagCategories.value = categories
    }
    storeTags.value = allTags.value.filter((tag: Schema['StoreTag']['type']) => store.value?.tagIds?.includes(tag.id))

    await loadStoreVotes()

  } catch (err) {
    captureHandledError(err, { context: 'StoreView.fetchData' })
    console.error(err)
  } finally {
    loading.value = false
  }
  // The shops of the store (a decided report or suggestion may have closed, removed or added one), then the reports and suggestions
  // (the person's own, and what waits for the owner or a moderator).
  if (store.value) await shops.load()
  if (!afterChange && store.value) await feedback.load()
}

async function deleteStore() {
  try {
    // Through the entity, so a leftover draft goes with the store.
    const entity = await STORE_DRAFT_TYPE.createEntity(draftDeps)
    if (await entity.load(storeId.value) === 'ready') await entity.remove()
    toast.success(t('stores.delete.success'))
    router.push('/stores')
  } catch (err: any) {
    captureHandledError(err, { context: 'StoreView.delete' })
    console.error(err)
    toast.error(t('stores.delete.failed') + ': ' + (err.message || ''))
  }
}

const canEdit = computed(() => !!store.value && can('update', storeSubject(store.value)))
const canDelete = computed(() => !!store.value && can('delete', storeSubject(store.value)))
/** Only staff review feedback; owners retain store-management actions. */
const access = useFeedbackAccess(STORES_MODULE_KEY, store)
const {isOwner, isStaff, canDecide} = access
const canManageStore = computed(() => isOwner.value || isStaff.value)
const isClosed = computed(() => !!store.value && isClosedStore(store.value))
const isLive = computed(() => !!store.value && isPublished(store.value))
/** Report and suggest are offered to people who may (`report`), and to guests, who are asked to sign in first. */
const canReport = computed(() => isLive.value && access.canReport.value)

const feedback = useTargetFeedback(STORES_MODULE_KEY, storeId, {canDecide: () => canDecide.value, onChanged: () => fetchData({afterChange: true})})
/** The store's shops: the card shows them, and a report that is about one names it from here. */
const shops = useStoreLocations(() => storeId.value)
/** What the page loaded for the store's own suggestion inputs, diffs and branch names. */
const feedbackContext = computed(() => ({tags: allTags.value, locations: new Map(shops.locations.value.map(location => [location.id, location]))}))

const {reportOpen, suggestOpen, signInOpen, openReport: openReportDialog, openSuggest: openSuggestDialog} = useFeedbackDialog()
/** The branch the report dialog starts on (a shop's flag); none: the store itself. */
const reportBranch = ref<string | undefined>(undefined)
/** The field the suggest dialog opens on (the banner asks for a new address); none: the person picks one. */
const suggestField = ref<SuggestibleField | null>(null)

/** Guests are asked to sign in first: only people with an account can report or suggest. */
function openReport(branchId?: string) {
  openReportDialog(() => { reportBranch.value = branchId })
}

function openSuggest(field: SuggestibleField | null = null) {
  openSuggestDialog(() => { suggestField.value = field })
}

const reopenStore = useStoreReopen(feedback)
const reopenRequest = useFeedbackSubmit(() => feedback.target)

async function reopen() {
  if (!(await reopenRequest.run(() => reopenStore(storeId.value), t('stores.feedback.banner.reopened')))) toast.error(reopenRequest.error.value)
}

const canRetakeScreenshot = computed(() =>
    !!store.value && can('update', subject('Store', {owner: 'someone-else'}) as any)
)

/** Staff (and only they) remove the screenshot, or allow it again; the owner and staff read why in the notice. */
const screenshotRemoval = useStoreScreenshotRemoval(() => storeId.value, () => fetchData({afterChange: true}))
const removeScreenshotOpen = ref(false)
const screenshotRemoved = computed(() => !!store.value?.screenshotRemovedAt)

function retakeScreenshot() {
  if (!store.value?.url) {
    toast.error(t('stores.retake.screenshot.noUrl'));
    return
  }
  // Amplify resolves (not rejects) on GraphQL errors, so surface lambda failures explicitly.
  const request = client.mutations.retakeStoreScreenshot({storeId: storeId.value})
      .then(({data, errors}: {data?: boolean | null; errors?: readonly {message: string}[]}) => {
        if (errors?.length || !data) {
          const err = new Error(errors?.map(e => e.message).join('; ') || 'Screenshot lambda returned no result')
          captureHandledError(err, {context: 'StoreView.retakeScreenshot', storeId: storeId.value})
          throw err
        }
        return data
      })
  toast.promise(
      request,
      {
        loading: t('stores.retake.screenshot.loading'),
        subtitle: t('stores.retake.screenshot.hint'),
        success: t('stores.retake.screenshot.success'),
        error: t('stores.retake.screenshot.failed'),
      }
  )
}

async function vote(value: 1 | -1) {
  const userId = user.value?.userId
  if (!userId) { toast.error(t('auth.login.required')); return }
  if (isClosed.value || voting.value) return
  voting.value = true
  let attempted = false
  try {
    const currentVotes = await loadStoreVotes()
    attempted = true
    await changeOwnVote(currentVotes, userId, value, {
      remove: id => client.models.Vote.delete({id}),
      update: (id, value) => client.models.Vote.update({id, value}),
      create: value => client.models.Vote.create({value, storeId: storeId.value}),
    })
  } catch (err: any) {
    captureHandledError(err, { context: 'StoreView.vote' })
    console.error(err)
    toast.error(t('stores.vote.failed') + ': ' + (err.message || ''))
  } finally {
    if (attempted) {
      voteVersion.value++
      try {
        await loadStoreVotes()
      } catch (err) {
        captureHandledError(err, {context: 'StoreView.loadVotes'})
      }
    }
    voting.value = false
  }
}

// What a visitor can do on this page, for the actions dialog and the keys: `E` edits, `F` favourites. Each is offered
// only when this visitor may do it.
const confirm = useActionConfirm()
const favouriteButton = ref<{ toggle: () => void; isFavourited: boolean } | null>(null)
usePageActions(() => [
  {
    id: 'item.edit',
    labelKey: 'common.edit',
    icon: 'mdi:pencil',
    key: 'e',
    permitted: () => canEdit.value,
    run: () => router.push(`${storePath(store.value!)}/edit`),
  },
  {
    id: 'item.favourite',
    labelKey: () => (favouriteButton.value?.isFavourited ? 'stores.unfavourite' : 'stores.favourite'),
    icon: 'mdi:heart-outline',
    key: 'f',
    permitted: () => favouriteButton.value !== null,
    run: () => favouriteButton.value?.toggle(),
  },
  {
    id: 'item.suggest',
    labelKey: 'stores.feedback.actions.suggest',
    icon: 'mdi:pencil-outline',
    permitted: () => canReport.value,
    run: () => openSuggest(),
  },
  {
    id: 'item.report',
    labelKey: 'stores.feedback.actions.report',
    icon: 'mdi:flag-outline',
    permitted: () => canReport.value,
    run: () => openReport(),
  },
  {
    id: 'item.reopen',
    labelKey: 'stores.feedback.banner.reopen',
    icon: 'mdi:lock-open-outline',
    permitted: () => canManageStore.value && isClosed.value,
    run: reopen,
  },
  {
    id: 'item.delete',
    labelKey: 'common.delete',
    icon: 'mdi:delete',
    permitted: () => canDelete.value,
    run: () => confirm.ask({message: t('stores.delete.confirm'), confirmLabel: t('common.delete'), onConfirm: deleteStore}),
  },
  {
    id: 'item.retakeScreenshot',
    labelKey: 'stores.retake.screenshot.label',
    icon: 'mdi:camera-retake',
    permitted: () => canRetakeScreenshot.value && !!store.value?.url && !screenshotRemoved.value,
    run: retakeScreenshot,
  },
  {id: 'item.back', labelKey: backLabelKey, icon: 'mdi:arrow-left', run: goBack},
])

onMounted(() => fetchData())
watch(() => route.query[DRAFT_PREVIEW_QUERY], () => fetchData())
</script>

<template>
  <v-container>
    <!-- Breadcrumbs on the left, back button on the right -->
    <div class="mb-8 flex flex-wrap items-center justify-between gap-3">
      <AppBreadcrumbs :items="breadcrumbs" flush/>
      <v-btn v-if="store && !loading" prepend-icon="mdi:arrow-left" @click="goBack">
        {{ t(backLabelKey) }}
      </v-btn>
    </div>

    <!-- Editors only: this page shows the published version while a newer draft exists. -->
    <DraftBanner v-if="store && !loading" :entity-id="store.id" :owner="store.owner" :published="isPublished(store)" :type="STORE_DRAFT_TYPE"/>

    <!-- Closed, website may be down, or (owner and moderators) taken offline and why. -->
    <StoreStatusBanner
        v-if="store && !loading"
        :busy="reopenRequest.busy.value"
        :can-manage="canManageStore"
        :can-suggest="canReport"
        :store="store"
        @reopen="reopen"
        @suggest-url="openSuggest('url')"
    />

    <div v-if="loading" class="flex min-h-60 items-center justify-center">
      <v-progress-circular :size="64" color="primary" indeterminate/>
    </div>

    <div v-else-if="store" class="grid grid-cols-1 items-start gap-8 md:grid-cols-12">
      <!-- Main column -->
      <div class="wired-stack max-md:wired-stack-tail flex flex-col gap-8 md:col-span-8">
        <!-- Tape sits outside the card: v-card clips its overflow, so tape inside it would be cut off. -->
        <div class="relative">
          <WashiTape :label="isPublished(store) ? undefined : t('drafts.draft')" :seed="store.id"/>
          <v-card class="p-6 md:p-8">
            <header class="flex items-start justify-between gap-4">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-bold tracking-widest text-primary uppercase">{{ t('stores.profileLabel') }}</span>
                  <v-chip v-if="!isPublished(store)" color="warning" size="x-small" variant="tonal">{{ t('drafts.draft') }}</v-chip>
                </div>
                <h1 class="mt-1 mb-0 text-3xl leading-tight font-bold break-words md:text-4xl">{{ store.name }}</h1>
              </div>

              <div class="flex shrink-0 items-center gap-1">
                <StoreFavouriteButton v-if="user" ref="favouriteButton" :store-id="storeId" compact/>
                <BottomSheetMenu v-if="canEdit || canDelete || canRetakeScreenshot || canReport" :title="t('common.moreOptions')" location="bottom end">
                  <template #activator="{props: menuProps}">
                    <v-btn :aria-label="t('common.moreOptions')" variant="text" icon="mdi:dots-vertical" size="small" v-bind="menuProps"/>
                  </template>
                  <v-list density="compact">
                    <v-list-item v-if="canEdit" :title="t('common.edit')" :to="`${storePath(store)}/edit`"
                                 aria-keyshortcuts="E" prepend-icon="mdi:pencil"/>
                    <v-list-item
                        v-if="canRetakeScreenshot && store.url && !screenshotRemoved"
                        :title="t('stores.retake.screenshot.label')"
                        prepend-icon="mdi:camera-retake"
                        @click="retakeScreenshot"
                    />
                    <v-list-item
                        v-if="canRetakeScreenshot && store.screenshotKey"
                        :title="t('stores.screenshotRemoval.menu.remove')"
                        prepend-icon="mdi:image-remove-outline"
                        @click="removeScreenshotOpen = true"
                    />
                    <v-list-item
                        v-if="canRetakeScreenshot && screenshotRemoved"
                        :title="t('stores.screenshotRemoval.menu.allow')"
                        prepend-icon="mdi:image-plus-outline"
                        @click="screenshotRemoval.allow()"
                    />
                    <v-list-item v-if="canReport" :title="t('stores.feedback.actions.suggest')" prepend-icon="mdi:pencil-outline" @click="openSuggest()"/>
                    <v-list-item v-if="canReport" :title="t('stores.feedback.actions.report')" prepend-icon="mdi:flag-outline" @click="openReport()"/>
                    <ConfirmDialog v-if="canDelete" :message="t('stores.delete.confirm')" @confirm="deleteStore">
                      <template #activator="{props: dp}">
                        <v-list-item :title="t('common.delete')" base-color="error" prepend-icon="mdi:delete"
                                     v-bind="dp"/>
                      </template>
                    </ConfirmDialog>
                  </v-list>
                </BottomSheetMenu>
              </div>
            </header>

            <!-- Date and website -->
            <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line/60 pb-4 text-sm text-medium-emphasis">
              <span class="inline-flex items-center gap-1.5">
                <v-icon size="16">mdi:calendar-outline</v-icon>
                {{ formatDate(store.createdAt) }}
              </span>
              <template v-if="store.url">
                <span aria-hidden="true">•</span>
                <a
                    :href="store.url"
                    class="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"
                    rel="noopener noreferrer"
                    target="_blank"
                >
                  {{ domain }}
                  <v-icon size="15">mdi:open-in-new</v-icon>
                </a>
              </template>
            </div>

            <StoreMaterialChips v-if="storeTags.length" :categories="tagCategories" :tags="storeTags" class="mt-5"/>

            <template v-if="store.description">
              <div class="my-6 border-t-2 border-dashed border-line"/>
              <MarkdownRenderer :content="store.description" class="text-base"/>
            </template>

            <v-alert
                v-if="canRetakeScreenshot && store.screenshotFailedAt"
                type="warning"
                variant="tonal"
                class="mt-8"
                :text="t('stores.screenshotFailedNotice')"
            />

            <StoreScreenshotRemovedNotice v-if="screenshotRemoved && canManageStore" :store="store" class="mt-8"/>

            <StoreWebsitePreview v-if="store.screenshotKey" :store="store" class="mt-8"/>

            <div class="mt-8 border-t border-line pt-6">
              <StoreRecommendButtons
                  :disabled="isClosed"
                  :disabled-reason="t('stores.feedback.closedVoting')"
                  :loading="voting"
                  :my-vote="myVote"
                  :votes="votes"
                  @vote="vote"
              />
            </div>
          </v-card>
        </div>

        <CommentSection
            :parent-id="storeId"
            :parent-owner="store.owner ?? undefined"
            :title="t('comments.storeTitle')"
            :vote-version="voteVersion"
            parent-field="storeId"
        />
      </div>

      <!-- Sidebar -->
      <aside class="wired-stack flex flex-col gap-6 [--wire-gap:1.5rem] md:col-span-4">
        <FeedbackOpenCard v-if="canDecide && feedback.waitingCount.value > 0" :context="feedbackContext" :entity="store" :feedback="feedback" :staff="isStaff"/>
        <StorePassportCard :feedback-actions="canReport" :store="store" @report="openReport()" @suggest="openSuggest()"/>
        <StoreLocationsCard :can-manage="canEdit" :can-report="canReport" :shops="shops" :store="store" @report="openReport" @suggest="openSuggest('locations')"/>
        <FeedbackMyCard v-if="user && (!isOwner || isStaff)" :context="feedbackContext" :entity="store" :feedback="feedback"/>

        <ContributorCard v-if="storeOwnerProfile" :profile="storeOwnerProfile"/>
        <v-card v-else-if="store.owner">
          <v-card-text class="p-6 flex flex-col items-center gap-3">
            <v-skeleton-loader height="96" type="avatar" width="96"/>
            <v-skeleton-loader type="text" width="120"/>
            <v-skeleton-loader type="text" width="80"/>
          </v-card-text>
        </v-card>

        <StoreRelatedTipsCard :store="store"/>
        <StoreAlternativesCard :store="store" :tags="storeTags"/>
      </aside>
    </div>

    <NotFoundPage v-else/>

    <template v-if="store">
      <StoreScreenshotRemoveDialog v-model="removeScreenshotOpen" :loading="screenshotRemoval.busy.value" @confirm="screenshotRemoval.remove"/>
      <FeedbackReportDialog v-model="reportOpen" :context="feedbackContext" :entity="store" :feedback="feedback" :sub-target-id="reportBranch"/>
      <FeedbackSuggestEditDialog v-model="suggestOpen" :context="feedbackContext" :entity="store" :feedback="feedback" :field="suggestField"/>
      <FeedbackSignInDialog v-model="signInOpen" :module="STORES_MODULE_KEY"/>
    </template>
  </v-container>
</template>
