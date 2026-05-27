<script lang="ts" setup>
import {computed, onMounted, ref, watch} from 'vue'
import {useRoute} from 'vue-router'
import {getUrl} from 'aws-amplify/storage'
import type {Schema} from '../../../amplify/data/resource'
import {useI18n} from 'vue-i18n'
import {useData} from '../../composables/useData'
import {useAuth} from '../../modules/auth/composables/useAuth'
import AppBreadcrumbs from '../../components/AppBreadcrumbs.vue'
import CenteredSpinner from '../../components/CenteredSpinner.vue'
import EmptyState from '../../components/EmptyState.vue'
import ProfileInfoCard from '../../modules/profile/components/ProfileInfoCard.vue'

interface SocialLinks {
  instagram?: string
  facebook?: string
  tiktok?: string
  bluesky?: string
  mastodon?: string
  discord?: string
}

const {t} = useI18n()
const route = useRoute()
const client = useData()
const {profile: currentUserProfile, checkStatus} = useAuth()

const profile = ref<Schema['Profile']['type'] | null>(null)
const profilePicUrl = ref('')
const tips = ref<Schema['Tip']['type'][]>([])
const stores = ref<Schema['Store']['type'][]>([])
const comments = ref<Schema['Comment']['type'][]>([])
const profileLoading = ref(true)
const resourcesLoading = ref(false)
const profileNotFound = ref(false)
const loadError = ref('')
const activeTab = ref('tips')

const routeUsername = computed(() => {
  const username = (route.params as { username?: string }).username
  if (typeof username !== 'string') return ''
  // Strip leading @ so both /profile/koen and /profile/@koen work
  return username.replace(/^@+/, '')
})
const usernameLabel = computed(() => routeUsername.value ? `@${routeUsername.value}` : '')
const displayName = computed(() => profile.value?.nickname || routeUsername.value)
const isOwner = computed(() =>
    !!currentUserProfile.value?.username &&
    currentUserProfile.value.username === routeUsername.value
)
const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: usernameLabel.value || t('publicProfile.title'), disabled: true}
])


function parseSocialLinks(value: unknown): SocialLinks {
  if (!value) {
    return {}
  }

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as SocialLinks
      return typeof parsed === 'object' && parsed !== null ? parsed : {}
    } catch {
      return {}
    }
  }

  return typeof value === 'object' && value !== null ? value as SocialLinks : {}
}

const socialLinks = computed(() => parseSocialLinks(profile.value?.socialLinks))

const externalSocialLinks = computed(() => {
  const links = socialLinks.value

  return [
    {
      key: 'instagram',
      label: t('publicProfile.social.instagram'),
      icon: 'mdi-instagram',
      url: links.instagram ? `https://instagram.com/${links.instagram}` : ''
    },
    {
      key: 'facebook',
      label: t('publicProfile.social.facebook'),
      icon: 'mdi-facebook',
      url: links.facebook ? `https://facebook.com/${links.facebook}` : ''
    },
    {
      key: 'tiktok',
      label: t('publicProfile.social.tiktok'),
      icon: 'mdi-music-note',
      url: links.tiktok ? `https://tiktok.com/@${links.tiktok}` : ''
    },
    {
      key: 'bluesky',
      label: t('publicProfile.social.bluesky'),
      icon: 'mdi-butterfly',
      url: links.bluesky ? `https://${links.bluesky}` : ''
    }
  ].filter(link => link.url)
})

const textSocialLinks = computed(() => {
  const links = socialLinks.value

  return [
    {
      key: 'mastodon',
      label: t('publicProfile.social.mastodon'),
      icon: 'mdi-mastodon',
      value: links.mastodon || ''
    },
    {
      key: 'discord',
      label: t('publicProfile.social.discord'),
      icon: 'mdi-discord',
      value: links.discord || ''
    }
  ].filter(link => link.value)
})

function truncate(text?: string | null, limit = 160) {
  if (!text) {
    return ''
  }

  return text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text
}

async function loadPublicProfile() {
  const username = routeUsername.value.trim()

  profileLoading.value = true
  resourcesLoading.value = false
  profileNotFound.value = false
  loadError.value = ''
  profile.value = null
  profilePicUrl.value = ''
  tips.value = []
  stores.value = []
  comments.value = []
  activeTab.value = 'tips'

  if (!username) {
    profileNotFound.value = true
    profileLoading.value = false
    return
  }

  try {
    const {data: profiles} = await client.models.Profile.list({
      filter: {username: {eq: username}}
    })

    const foundProfile = profiles[0] ?? null
    profile.value = foundProfile

    if (!foundProfile) {
      profileNotFound.value = true
      return
    }

    if (foundProfile.profilePic) {
      try {
        const result = await getUrl({path: foundProfile.profilePic})
        profilePicUrl.value = result.url.toString()
      } catch {
        profilePicUrl.value = ''
      }
    }

    resourcesLoading.value = true

    const [tipsResponse, storesResponse, commentsResponse] = await Promise.all([
      client.models.Tip.list({filter: {owner: {contains: foundProfile.userId}}}),
      client.models.Store.list({filter: {owner: {contains: foundProfile.userId}}}),
      client.models.Comment.list({filter: {owner: {contains: foundProfile.userId}}})
    ])

    tips.value = tipsResponse.data
    stores.value = storesResponse.data
    comments.value = commentsResponse.data
  } catch (error) {
    console.error('Failed to load public profile:', error)
    loadError.value = t('publicProfile.loadFailed')
  } finally {
    profileLoading.value = false
    resourcesLoading.value = false
  }
}

watch(routeUsername, () => {
  void loadPublicProfile()
}, {immediate: true})

onMounted(() => {
  void checkStatus()
})
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <CenteredSpinner v-if="profileLoading" :size="56"/>

    <v-alert v-else-if="loadError" type="error" variant="tonal">
      {{ loadError }}
    </v-alert>

    <v-card v-else-if="profileNotFound" class="glass-card" elevation="0">
      <EmptyState icon="mdi-account-search" :title="t('publicProfile.notFoundTitle')" :text="t('publicProfile.notFoundText')"/>
    </v-card>

    <v-row v-else-if="profile" class="align-start">
      <v-col cols="12" md="4">
        <ProfileInfoCard
            :profile="profile"
            :profile-pic-url="profilePicUrl"
            :display-name="displayName"
            :username-label="usernameLabel"
            :is-owner="isOwner"
            :route-username="routeUsername"
            :external-links="externalSocialLinks"
            :text-links="textSocialLinks"
        />
      </v-col>

      <v-col cols="12" md="8">
        <v-card class="glass-card" elevation="0">
          <v-tabs v-model="activeTab" color="primary">
            <v-tab value="tips">
              {{ t('publicProfile.tabs.tips') }}
              <v-chip class="ml-2" color="primary" size="small" variant="tonal">{{ tips.length }}</v-chip>
            </v-tab>
            <v-tab value="stores">
              {{ t('publicProfile.tabs.stores') }}
              <v-chip class="ml-2" color="primary" size="small" variant="tonal">{{ stores.length }}</v-chip>
            </v-tab>
            <v-tab value="comments">
              {{ t('publicProfile.tabs.comments') }}
              <v-chip class="ml-2" color="primary" size="small" variant="tonal">{{ comments.length }}</v-chip>
            </v-tab>
          </v-tabs>

          <v-divider></v-divider>

          <v-window v-model="activeTab">
            <v-window-item value="tips">
              <v-card-text class="pa-6">
                <template v-if="resourcesLoading">
                  <v-skeleton-loader v-for="item in 3" :key="`tip-skeleton-${item}`" class="mb-4" type="article"/>
                </template>
                <template v-else-if="tips.length">
                  <v-card v-for="tip in tips" :key="tip.id" class="mb-4" rounded="xl" variant="tonal">
                    <v-card-title class="pb-2">{{ tip.title }}</v-card-title>
                    <v-card-text class="text-medium-emphasis">{{ truncate(tip.content) }}</v-card-text>
                    <v-card-actions class="px-4 pb-4">
                      <v-btn :to="`/tips/${tip.id}`" color="primary" variant="text">
                        {{ t('publicProfile.actions.viewTip') }}
                      </v-btn>
                    </v-card-actions>
                  </v-card>
                </template>
                <EmptyState v-else icon="mdi-lightbulb-off-outline" :title="t('publicProfile.empty.tipsTitle')" :text="t('publicProfile.empty.tipsText')"/>
              </v-card-text>
            </v-window-item>

            <v-window-item value="stores">
              <v-card-text class="pa-6">
                <template v-if="resourcesLoading">
                  <v-skeleton-loader v-for="item in 3" :key="`store-skeleton-${item}`" class="mb-4" type="article"/>
                </template>
                <template v-else-if="stores.length">
                  <v-card v-for="store in stores" :key="store.id" class="mb-4" rounded="xl" variant="tonal">
                    <v-card-title class="pb-2">{{ store.name }}</v-card-title>
                    <v-card-subtitle v-if="store.url" class="pt-0">
                      <a :href="store.url || undefined" class="text-primary text-decoration-none"
                         rel="noopener noreferrer" target="_blank">
                        {{ store.url }}
                      </a>
                    </v-card-subtitle>
                    <v-card-text class="text-medium-emphasis">
                      {{ truncate(store.description, 180) || t('common.noDescription') }}
                    </v-card-text>
                  </v-card>
                </template>
                <EmptyState v-else icon="mdi-store-off" :title="t('publicProfile.empty.storesTitle')" :text="t('publicProfile.empty.storesText')"/>
              </v-card-text>
            </v-window-item>

            <v-window-item value="comments">
              <v-card-text class="pa-6">
                <template v-if="resourcesLoading">
                  <v-skeleton-loader v-for="item in 3" :key="`comment-skeleton-${item}`" class="mb-4" type="article"/>
                </template>
                <template v-else-if="comments.length">
                  <v-card v-for="comment in comments" :key="comment.id" class="mb-4" rounded="xl" variant="tonal">
                    <v-card-text class="pb-2 text-medium-emphasis">{{ truncate(comment.content, 180) }}</v-card-text>
                    <v-card-actions class="px-4 pb-4">
                      <v-btn :to="`/stores/${comment.storeId}`" color="primary" variant="text">
                        {{ t('publicProfile.actions.viewStore') }}
                      </v-btn>
                    </v-card-actions>
                  </v-card>
                </template>
                <EmptyState v-else icon="mdi-comment-off-outline" :title="t('publicProfile.empty.commentsTitle')" :text="t('publicProfile.empty.commentsText')"/>
              </v-card-text>
            </v-window-item>
          </v-window>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
