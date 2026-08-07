<script setup lang="ts">
definePage({meta: {action: 'read', subject: 'Store'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'
import {useBackNavigation} from '@/composables/useBackNavigation'
import {useData} from '@/composables/useData'
import {useI18n} from 'vue-i18n'
import {getAssetUrl} from '@/utils/assetUrl'
import {useProfileCache} from '@/composables/useProfileCache'
import StorePriceRangeFact from '@/modules/stores/components/StorePriceRangeFact.vue'
import StoreShippingTimeFact from '@/modules/stores/components/StoreShippingTimeFact.vue'
import StoreShipFromFact from '@/modules/stores/components/StoreShipFromFact.vue'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import NotFoundPage from '@/components/ui/NotFoundPage.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import CommentSection from '@/modules/comments/components/CommentSection.vue'
import StoreFavouriteButton from '@/modules/stores/components/StoreFavouriteButton.vue'
import ProfileInfoCard from '@/modules/users/components/ProfileInfoCard.vue'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {goBack} = useBackNavigation('/stores')
const {user} = useAuth()
const storeId = (route.params as any).id as string

const store = ref<Schema['Store']['type'] | null>(null)
const storeOwnerId = computed(() => store.value?.owner ?? null)
const {profile: storeOwnerProfile} = useProfileCache(storeOwnerId)
const storeTags = ref<Schema['StoreTag']['type'][]>([])
const votes = ref<Schema['Vote']['type'][]>([])
const myVote = ref<Schema['Vote']['type'] | null>(null)
const loading = ref(true)

const breadcrumbs = ref([
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: '...', disabled: true}
])

const storeSubject = (value: NonNullable<typeof store.value>) => subject('Store', value) as any
const voteCount = computed(() =>
    votes.value.reduce((acc: number, v: Schema['Vote']['type']) => acc + (v.value || 0), 0)
)

const storeDomain = computed(() => {
  try {
    return store.value?.url ? new URL(store.value.url).hostname.replace(/^www\./, '') : ''
  } catch (err) {
    captureHandledError(err, { context: 'StoreView.urlParse' })
    return store.value?.url ?? ''
  }
})

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {day: '2-digit', month: 'short', year: 'numeric'}).format(new Date(value))
}

async function fetchData() {
  loading.value = true
  try {
    const res = await client.models.Store.get({id: storeId})
    store.value = res.data
    if (store.value?.name) breadcrumbs.value[2].title = store.value.name

    // Fetch tags for this store
    if (store.value?.tagIds?.length) {
      const {data: allTags} = await client.models.StoreTag.list()
      storeTags.value = allTags.filter((t: Schema['StoreTag']['type']) => store.value!.tagIds!.includes(t.id))
    }

    const {data: vts} = await client.models.Vote.list({filter: {storeId: {eq: storeId}}})
    votes.value = vts

    if (user.value) {
      const {data: myVotes} = await client.models.Vote.list({
        filter: {storeId: {eq: storeId}},
        authMode: 'userPool'
      })
      myVote.value = myVotes[0] ?? null
    }

  } catch (err) {
    captureHandledError(err, { context: 'StoreView.fetchData' })
    console.error(err)
  } finally {
    loading.value = false
  }
}

async function deleteStore() {
  try {
    await client.models.Store.delete({id: storeId}, {authMode: 'userPool'})
    toast.success(t('stores.deleteSuccess'))
    router.push('/stores')
  } catch (err: any) {
    captureHandledError(err, { context: 'StoreView.delete' })
    console.error(err)
    toast.error(t('stores.deleteFailed') + ': ' + (err.message || ''))
  }
}

const canEdit = computed(() => !!store.value && can('update', storeSubject(store.value)))
const canDelete = computed(() => !!store.value && can('delete', storeSubject(store.value)))
const canRetakeScreenshot = computed(() =>
    !!store.value && can('update', subject('Store', {owner: 'someone-else'}) as any)
)

function retakeScreenshot() {
  if (!store.value?.url) {
    toast.error(t('stores.retakeScreenshotNoUrl'));
    return
  }
  toast.promise(
      client.mutations.retakeStoreScreenshot({storeId}, {authMode: 'userPool'}),
      {
        loading: t('stores.retakeScreenshotLoading'),
        subtitle: t('stores.retakeScreenshotHint'),
        success: t('stores.retakeScreenshotSuccess'),
        error: t('stores.retakeScreenshotFailed'),
      }
  )
}

async function vote(value: number) {
  if (!user.value) { toast.error(t('auth.loginRequired')); return }
  try {
    const {data: myVotes} = await client.models.Vote.list({
      filter: {storeId: {eq: storeId}},
      authMode: 'userPool'
    })
    const hadSameVote = myVotes.some((v: Schema['Vote']['type']) => v.value === value)
    await Promise.all(myVotes.map((v: Schema['Vote']['type']) => client.models.Vote.delete({id: v.id}, {authMode: 'userPool'})))

    if (hadSameVote) {
      myVote.value = null
    } else {
      const {data: newVote} = await client.models.Vote.create({value, storeId}, {authMode: 'userPool'})
      myVote.value = newVote
    }

    const {data: freshVotes} = await client.models.Vote.list({filter: {storeId: {eq: storeId}}})
    votes.value = freshVotes
  } catch (err: any) {
    captureHandledError(err, { context: 'StoreView.vote' })
    console.error(err)
    toast.error(t('stores.voteFailed') + ': ' + (err.message || ''))
  }
}

onMounted(fetchData)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="loading" class="d-flex align-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="64" color="primary" indeterminate/>
    </div>

    <template v-else-if="store">
      <div class="d-flex align-center ga-2 mb-4">
        <v-btn prepend-icon="mdi:arrow-left" variant="tonal" @click="goBack">
          {{ t('stores.backToStores') }}
        </v-btn>
      </div>

      <v-row class="mb-6">
        <v-col cols="12" md="9">
          <v-card class="tactile-card h-100 overflow-hidden" elevation="0">
            <div class="d-flex h-100">

              <!-- Reddit-style vote column -->
              <div class="vote-column d-flex flex-column align-center justify-start pa-4 ga-1">
                <v-btn
                    :color="myVote?.value === 1 ? 'success' : undefined"
                    :variant="myVote?.value === 1 ? 'tonal' : 'plain'"
                    density="comfortable"
                    icon
                    @click="vote(1)"
                >
                  <v-icon size="22">mdi:arrow-up-bold</v-icon>
                </v-btn>
                <span
                    :class="voteCount > 0 ? 'text-success' : voteCount < 0 ? 'text-error' : 'text-medium-emphasis'"
                    class="font-weight-black vote-score"
                >{{ voteCount }}</span>
                <v-btn
                    :color="myVote?.value === -1 ? 'error' : undefined"
                    :variant="myVote?.value === -1 ? 'tonal' : 'plain'"
                    density="comfortable"
                    icon
                    @click="vote(-1)"
                >
                  <v-icon size="22">mdi:arrow-down-bold</v-icon>
                </v-btn>
              </div>

              <!-- Main content -->
              <div class="flex-grow-1 min-w-0">
                <v-card-item class="px-6 pt-4 pb-0">
                  <v-card-title class="text-headline-medium font-weight-black text-break px-0 py-0 text-wrap">{{
                      store.name
                    }}
                  </v-card-title>
                  <v-card-subtitle class="d-flex align-center flex-wrap ga-2 px-0 py-0 mt-1 opacity-100">
                    <div class="d-flex align-center ga-1">
                      <v-icon size="13">mdi:calendar-outline</v-icon>
                      <span>{{ formatDate(store.createdAt) }}</span>
                    </div>
                    <a
                        v-if="store.url"
                        :href="store.url"
                        class="d-flex align-center ga-1 text-primary text-decoration-none"
                        target="_blank"
                    >
                      <img
                          v-if="store.faviconUrl"
                          :alt="store.name ?? ''"
                          :src="store.faviconUrl"
                          style="width:13px;height:13px;object-fit:contain;border-radius:2px;flex-shrink:0"
                          @error="($event.target as HTMLImageElement).style.display = 'none'"
                      />
                      <v-icon v-else size="13">mdi:web</v-icon>
                      <span>{{ storeDomain }}</span>
                      <v-icon size="11">mdi:open-in-new</v-icon>
                    </a>
                    <StorePriceRangeFact :store="store"/>
                    <StoreShippingTimeFact :store="store"/>
                    <StoreShipFromFact :store="store"/>
                  </v-card-subtitle>
                  <template #append>
                    <div class="d-flex align-center ga-1">
                      <StoreFavouriteButton v-if="user" :store-id="storeId" compact/>
                      <v-menu v-if="canEdit || canDelete || canRetakeScreenshot" location="bottom end">
                        <template #activator="{props: menuProps}">
                          <v-btn icon="mdi:dots-vertical" size="small" v-bind="menuProps" variant="text"/>
                        </template>
                        <v-list density="compact">
                          <v-list-item v-if="canEdit" :title="t('common.edit')" :to="`/stores/${storeId}/edit`"
                                       prepend-icon="mdi:pencil"/>
                          <v-list-item
                              v-if="canRetakeScreenshot && store.url"
                              :title="t('stores.retakeScreenshot')"
                              prepend-icon="mdi:camera-retake"
                              @click="retakeScreenshot"
                          />
                          <ConfirmDialog v-if="canDelete" :message="t('stores.deleteConfirm')" @confirm="deleteStore">
                            <template #activator="{props: dp}">
                              <v-list-item :title="t('common.delete')" base-color="error" prepend-icon="mdi:delete"
                                           v-bind="dp"/>
                            </template>
                          </ConfirmDialog>
                        </v-list>
                      </v-menu>
                    </div>
                  </template>
                </v-card-item>

                <v-card-text class="px-6 pt-4 pb-6">
                  <!-- Description -->
                  <p v-if="store.description" class="text-body-large text-medium-emphasis mb-4" style="line-height:1.8">
                    {{ store.description }}
                  </p>

                  <!-- Tags -->
                  <div v-if="storeTags.length" class="d-flex flex-wrap ga-1 mb-4">
                    <v-chip
                        v-for="tag in storeTags"
                        :key="tag.id"
                        :color="tag.color || undefined"
                        size="small"
                        variant="tonal"
                    >{{ tag.name }}
                    </v-chip>
                  </div>

                  <!-- Screenshot preview -->
                  <div v-if="store.screenshotKey" class="mb-4">
                    <div class="text-body-small text-medium-emphasis mb-1 d-flex align-center ga-1">
                      <v-icon size="12">mdi:image-outline</v-icon>
                      {{ t('stores.websitePreview') }}
                    </div>
                    <v-img
                        :src="getAssetUrl(store.screenshotKey)"
                        class="rounded-lg"
                        cover
                        max-height="200"
                        style="max-width: 420px; opacity: 0.85"
                    >
                      <template #error>
                        <div class="d-flex align-center justify-center fill-height text-medium-emphasis pa-6"
                             style="height: 80px">
                          <v-icon class="mr-2" size="18">mdi:image-broken-variant</v-icon>
                          {{ t('stores.previewUnavailable') }}
                        </div>
                      </template>
                    </v-img>
                  </div>
                </v-card-text>
              </div>
            </div>
          </v-card>
        </v-col>

        <v-col cols="12" md="3">
          <div class="d-flex flex-column ga-4">
            <ProfileInfoCard v-if="storeOwnerProfile" :profile="storeOwnerProfile" :show-edit-button="false"/>
            <v-card v-else-if="store.owner" class="tactile-card" elevation="0">
              <v-card-text class="pa-6 d-flex flex-column align-center ga-3">
                <v-skeleton-loader height="96" type="avatar" width="96"/>
                <v-skeleton-loader type="text" width="120"/>
                <v-skeleton-loader type="text" width="80"/>
              </v-card-text>
            </v-card>
          </div>
        </v-col>
      </v-row>

      <!-- Comments -->
      <CommentSection
          :parent-id="storeId"
          :parent-label="store?.name ?? undefined"
          enable-audit
          parent-field="storeId"
      />

    </template>

    <NotFoundPage v-else/>
  </v-container>
</template>

<style scoped>
.vote-column {
  min-width: 64px;
  border-right: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.vote-score {
  font-size: 1.1rem;
  line-height: 1;
  text-align: center;
  display: block;
  width: 100%;
}
</style>
