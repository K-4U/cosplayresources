<script lang="ts" setup>
import {computed, ref, watch} from 'vue'
import {useRoute} from 'vue-router'
import type {Schema} from '../../../../amplify/data/resource'
import {useI18n} from 'vue-i18n'
import {useData} from '../../../composables/useData'
import {useSettingsStore} from '../../../stores/settings'
import AppBreadcrumbs from '../../../components/layout/AppBreadcrumbs.vue'
import ViewModeToggle from '../../../components/ui/ViewModeToggle.vue'
import ProfileInfoCard from '../../../modules/profile/components/ProfileInfoCard.vue'
import ProfileBioCard from '../../../modules/profile/components/ProfileBioCard.vue'

const {t} = useI18n()
const route = useRoute()
const client = useData()
const settings = useSettingsStore()

const profile = ref<Schema['Profile']['type'] | null>(null)
const tips = ref<Schema['Tip']['type'][]>([])
const stores = ref<Schema['Store']['type'][]>([])
const comments = ref<Schema['Comment']['type'][]>([])
const profileLoading = ref(true)
const resourcesLoading = ref(false)
const profileNotFound = ref(false)
const loadError = ref('')

type CommentContext = { title: string; route: string }
const commentContextMap = ref<Record<string, CommentContext>>({})

async function enrichComments(commentList: Schema['Comment']['type'][]) {
  const storeIds = [...new Set(commentList.map(c => c.storeId).filter(Boolean) as string[])]
  const tipIds = [...new Set(commentList.map(c => (c as any).tipId).filter(Boolean) as string[])]
  const newsIds = [...new Set(commentList.map(c => c.newsItemId).filter(Boolean) as string[])]

  const [storeResults, tipResults, newsResults] = await Promise.all([
    Promise.all(storeIds.map(id => client.models.Store.get({id}).catch(() => null))),
    Promise.all(tipIds.map(id => (client.models.Tip as any).get({id}).catch(() => null))),
    Promise.all(newsIds.map(id => (client.models.NewsItem as any).get({id}).catch(() => null))),
  ])

  const map: Record<string, CommentContext> = {}
  for (const c of commentList) {
    if (c.storeId) {
      const store = storeResults[storeIds.indexOf(c.storeId)]?.data
      map[c.id] = {title: store?.name ?? t('home.dashboard.onAStore'), route: `/stores/${c.storeId}`}
    } else if ((c as any).tipId) {
      const tip = tipResults[tipIds.indexOf((c as any).tipId)]?.data
      map[c.id] = {title: tip?.title ?? t('home.dashboard.onATip'), route: `/tips/${(c as any).tipId}`}
    } else if (c.newsItemId) {
      const news = newsResults[newsIds.indexOf(c.newsItemId)]?.data
      map[c.id] = {title: news?.title ?? t('home.dashboard.onNews'), route: `/news/${c.newsItemId}`}
    }
  }
  commentContextMap.value = map
}

const routeUsername = computed(() => {
  const username = (route.params as { username?: string }).username
  if (typeof username !== 'string') return ''
  return username.replace(/^@+/, '')
})

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: routeUsername.value ? `@${routeUsername.value}` : t('publicProfile.title'), disabled: true}
])

function truncate(text?: string | null, limit = 200) {
  if (!text) return ''
  return text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text
}

async function loadPublicProfile() {
  const username = routeUsername.value.trim()
  profileLoading.value = true
  resourcesLoading.value = false
  profileNotFound.value = false
  loadError.value = ''
  profile.value = null
  tips.value = []
  stores.value = []
  comments.value = []

  if (!username) {
    profileNotFound.value = true
    profileLoading.value = false
    return
  }

  try {
    const {data: profiles} = await client.models.Profile.list({filter: {username: {eq: username}}})
    const foundProfile = profiles[0] ?? null
    profile.value = foundProfile

    if (!foundProfile) {
      profileNotFound.value = true
      return
    }

    resourcesLoading.value = true
    const [tipsRes, storesRes, commentsRes] = await Promise.all([
      client.models.Tip.list({filter: {owner: {contains: foundProfile.userId}, published: {eq: true}}}),
      client.models.Store.list({filter: {owner: {contains: foundProfile.userId}}}),
      client.models.Comment.list({filter: {owner: {contains: foundProfile.userId}, deleted: {ne: true}}})
    ])
    tips.value = tipsRes.data
    stores.value = storesRes.data
    comments.value = commentsRes.data
    void enrichComments(commentsRes.data)
  } catch (error) {
    console.error('Failed to load public profile:', error)
    loadError.value = t('publicProfile.loadFailed')
  } finally {
    profileLoading.value = false
    resourcesLoading.value = false
  }
}

watch(routeUsername, () => { void loadPublicProfile() }, {immediate: true})
</script>

<template>
  <v-container class="py-6">
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="profileLoading" class="d-flex align-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="56" color="primary" indeterminate/>
    </div>

    <v-alert v-else-if="loadError" type="error" variant="tonal">{{ loadError }}</v-alert>

    <v-card v-else-if="profileNotFound" class="glass-card" elevation="0">
      <v-empty-state :text="t('publicProfile.notFoundText')" :title="t('publicProfile.notFoundTitle')"
                     icon="mdi:account-search"/>
    </v-card>

    <template v-else-if="profile">
      <!-- Top row: identity left, bio+socials right -->
      <v-row class="align-stretch mb-4">
        <v-col cols="12" md="4">
          <ProfileInfoCard :profile="profile" :show-edit-button="true"/>
        </v-col>
        <v-col cols="12" md="8">
          <ProfileBioCard :profile="profile"/>
        </v-col>
      </v-row>

      <!-- Comments -->
      <v-card class="glass-card mb-4" elevation="0">
        <v-card-text class="pa-6">
          <div class="d-flex align-center ga-2 mb-4">
            <v-icon color="primary">mdi:comment-outline</v-icon>
            <span class="text-h6 font-weight-bold">{{ t('publicProfile.tabs.comments') }}</span>
            <v-chip v-if="!resourcesLoading" color="primary" size="small" variant="tonal">{{ comments.length }}</v-chip>
          </div>
          <template v-if="resourcesLoading">
            <v-skeleton-loader v-for="i in 2" :key="`comment-sk-${i}`" class="mb-3" type="article"/>
          </template>
          <template v-else-if="comments.length">
            <v-card v-for="comment in comments" :key="comment.id"
                    :to="commentContextMap[comment.id]?.route"
                    class="mb-3" rounded="xl" variant="tonal">
              <v-card-text class="pb-2">
                <div v-if="commentContextMap[comment.id]" class="text-caption text-medium-emphasis mb-1">
                  {{ t('publicProfile.commentOn') }}
                  <router-link :to="commentContextMap[comment.id].route"
                               class="text-primary text-decoration-none font-weight-medium"
                               @click.stop>
                    {{ commentContextMap[comment.id].title }}
                  </router-link>
                </div>
                <div class="text-body-2">{{ truncate(comment.content, 200) }}</div>
              </v-card-text>
            </v-card>
          </template>
          <v-empty-state v-else :text="t('publicProfile.empty.commentsText')"
                         :title="t('publicProfile.empty.commentsTitle')"
                         icon="mdi:comment-off-outline"/>
        </v-card-text>
      </v-card>

      <!-- Tips -->
      <v-card class="glass-card mb-4" elevation="0">
        <v-card-text class="pa-6">
          <div class="d-flex align-center ga-2 mb-4">
            <v-icon color="primary">mdi:lightbulb-outline</v-icon>
            <span class="text-h6 font-weight-bold">{{ t('publicProfile.tabs.tips') }}</span>
            <v-chip v-if="!resourcesLoading" color="primary" size="small" variant="tonal">{{ tips.length }}</v-chip>
            <v-spacer/>
            <ViewModeToggle v-if="tips.length" v-model="settings.tipsViewMode"/>
          </div>
          <template v-if="resourcesLoading">
            <v-skeleton-loader v-for="i in 2" :key="`tip-sk-${i}`" class="mb-3" type="article"/>
          </template>
          <template v-else-if="tips.length">
            <v-row v-if="settings.tipsViewMode === 'grid'" dense>
              <v-col v-for="tip in tips" :key="tip.id" cols="12" sm="6" md="4">
                <v-card class="h-100" rounded="xl" variant="tonal">
                  <v-card-title class="text-body-1 font-weight-semibold pb-1">{{ tip.title }}</v-card-title>
                  <v-card-text class="text-medium-emphasis pt-0">{{ truncate(tip.content, 120) }}</v-card-text>
                  <v-card-actions class="px-4 pb-3">
                    <v-btn :to="`/tips/${tip.id}`" color="primary" size="small" variant="text">{{ t('publicProfile.actions.viewTip') }}</v-btn>
                  </v-card-actions>
                </v-card>
              </v-col>
            </v-row>
            <template v-else>
              <v-card v-for="tip in tips" :key="tip.id" class="mb-3" rounded="xl" variant="tonal">
                <v-card-title class="text-body-1 font-weight-semibold pb-1">{{ tip.title }}</v-card-title>
                <v-card-text class="text-medium-emphasis pt-0">{{ truncate(tip.content) }}</v-card-text>
                <v-card-actions class="px-4 pb-3">
                  <v-btn :to="`/tips/${tip.id}`" color="primary" size="small" variant="text">{{ t('publicProfile.actions.viewTip') }}</v-btn>
                </v-card-actions>
              </v-card>
            </template>
          </template>
          <v-empty-state v-else :text="t('publicProfile.empty.tipsText')" :title="t('publicProfile.empty.tipsTitle')"
                         icon="mdi:lightbulb-off-outline"/>
        </v-card-text>
      </v-card>

      <!-- Stores -->
      <v-card class="glass-card" elevation="0">
        <v-card-text class="pa-6">
          <div class="d-flex align-center ga-2 mb-4">
            <v-icon color="primary">mdi:store-outline</v-icon>
            <span class="text-h6 font-weight-bold">{{ t('publicProfile.tabs.stores') }}</span>
            <v-chip v-if="!resourcesLoading" color="primary" size="small" variant="tonal">{{ stores.length }}</v-chip>
            <v-spacer/>
            <ViewModeToggle v-if="stores.length" v-model="settings.storesViewMode"/>
          </div>
          <template v-if="resourcesLoading">
            <v-skeleton-loader v-for="i in 2" :key="`store-sk-${i}`" class="mb-3" type="article"/>
          </template>
          <template v-else-if="stores.length">
            <v-row v-if="settings.storesViewMode === 'grid'" dense>
              <v-col v-for="store in stores" :key="store.id" cols="12" sm="6" md="4">
                <v-card class="h-100" rounded="xl" variant="tonal">
                  <v-card-title class="text-body-1 font-weight-semibold pb-1">{{ store.name }}</v-card-title>
                  <v-card-subtitle v-if="store.url" class="pt-0">
                    <a :href="store.url || undefined" class="text-primary text-decoration-none" rel="noopener noreferrer" target="_blank">{{ store.url }}</a>
                  </v-card-subtitle>
                  <v-card-text class="text-medium-emphasis pt-1">{{ truncate(store.description, 120) || t('common.noDescription') }}</v-card-text>
                </v-card>
              </v-col>
            </v-row>
            <template v-else>
              <v-card v-for="store in stores" :key="store.id" class="mb-3" rounded="xl" variant="tonal">
                <v-card-title class="text-body-1 font-weight-semibold pb-1">{{ store.name }}</v-card-title>
                <v-card-subtitle v-if="store.url" class="pt-0">
                  <a :href="store.url || undefined" class="text-primary text-decoration-none" rel="noopener noreferrer" target="_blank">{{ store.url }}</a>
                </v-card-subtitle>
                <v-card-text class="text-medium-emphasis pt-1">{{ truncate(store.description) || t('common.noDescription') }}</v-card-text>
              </v-card>
            </template>
          </template>
          <v-empty-state v-else :text="t('publicProfile.empty.storesText')"
                         :title="t('publicProfile.empty.storesTitle')"
                         icon="mdi:store-off"/>
        </v-card-text>
      </v-card>
    </template>
  </v-container>
</template>
