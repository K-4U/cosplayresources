<script setup lang="ts">
import {computed, onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import type {Schema} from '../../../amplify/data/resource.ts'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useToastStore} from '../../stores/toast'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import {getAssetUrl} from '../../utils/assetUrl'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import CenteredSpinner from '../../components/feedback/CenteredSpinner.vue'
import UserAvatar from '../../modules/auth/components/UserAvatar.vue'
import ConfirmDialog from '../../components/ui/ConfirmDialog.vue'
import EmptyState from '../../components/feedback/EmptyState.vue'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {user, profile: currentUserProfile, isAdmin} = useAuth()
const storeId = (route.params as any).id as string

const store = ref<Schema['Store']['type'] | null>(null)
const storeOwnerProfile = ref<Schema['Profile']['type'] | null>(null)
const comments = ref<(Schema['Comment']['type'] & { profile?: Schema['Profile']['type'] })[]>([])
const votes = ref<Schema['Vote']['type'][]>([])
// Tracks the current user's own vote, loaded separately via userPool auth (owner-restricted)
const myVote = ref<Schema['Vote']['type'] | null>(null)
const loading = ref(true)
const commentContent = ref('')
const submittingComment = ref(false)

const breadcrumbs = ref([
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: '...', disabled: true}
])

const voteCount = computed(() =>
    votes.value.reduce((acc: number, v: Schema['Vote']['type']) => acc + (v.value || 0), 0)
)

async function fetchData() {
  loading.value = true
  try {
    const res = await client.models.Store.get({id: storeId})
    store.value = res.data

    if (store.value?.name) {
      breadcrumbs.value[2].title = store.value.name
    }

    if (res.data?.owner) {
      const owner = res.data.owner
      const candidates = [owner, ...owner.split('::')].filter(Boolean)
      let ownerProfile: Schema['Profile']['type'] | null = null
      for (const id of candidates) {
        const {data: p} = await client.models.Profile.get({userId: id})
        if (p) {
          ownerProfile = p;
          break
        }
      }
      if (!ownerProfile) {
        for (const username of candidates) {
          const {data: found} = await client.models.Profile.list({filter: {username: {eq: username}}})
          if (found[0]) {
            ownerProfile = found[0];
            break
          }
        }
      }
      storeOwnerProfile.value = ownerProfile
    }

    const {data: comms} = await client.models.Comment.list({
      filter: {storeId: {eq: storeId}}
    })

    const commentsWithProfiles = await Promise.all(comms.map(async (c) => {
      if (c.owner) {
        // Amplify owner can be Cognito sub OR username — try both routes
        const candidates = [c.owner, ...c.owner.split('::')].filter(Boolean)
        let p: Schema['Profile']['type'] | null = null

        // Route 1: owner matches Profile.userId (Cognito sub)
        for (const id of candidates) {
          const {data: found} = await client.models.Profile.get({userId: id})
          if (found) {
            p = found;
            break
          }
        }

        // Route 2: owner is Cognito username — search Profile.username
        if (!p) {
          for (const username of candidates) {
            const {data: found} = await client.models.Profile.list({
              filter: {username: {eq: username}}
            })
            if (found[0]) {
              p = found[0];
              break
            }
          }
        }

        return {...c, profile: p || undefined}
      }
      return c
    }))

    comments.value = commentsWithProfiles.sort((a: any, b: any) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )

    const {data: vts} = await client.models.Vote.list({filter: {storeId: {eq: storeId}}})
    votes.value = vts

    // Load the current user's own vote via userPool auth (server-side owner restriction — reliable regardless of owner string format)
    if (user.value) {
      const {data: myVotes} = await client.models.Vote.list({
        filter: {storeId: {eq: storeId}},
        authMode: 'userPool'
      })
      myVote.value = myVotes[0] ?? null
    }
  } catch (err) {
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
    console.error(err)
    toast.error(t('stores.deleteFailed') + ': ' + (err.message || ''))
  }
}

const isOwner = (ownerId?: string | null) => user.value && ownerId === user.value.userId
const canEdit = (ownerId?: string | null) => isAdmin.value || isOwner(ownerId)

async function addComment() {
  if (!commentContent.value) return
  if (!user.value) {
    toast.error(t('auth.loginRequired'))
    return
  }
  submittingComment.value = true
  try {
    const {data} = await client.models.Comment.create({
      content: commentContent.value,
      storeId: storeId
    }, {authMode: 'userPool'})
    if (data) {
      comments.value.unshift({...data, profile: currentUserProfile.value ?? undefined})
    }
    commentContent.value = ''
    toast.success(t('comments.postSuccess'))
  } catch (err: any) {
    console.error(err)
    toast.error(t('comments.postFailed') + ': ' + (err.message || ''))
  } finally {
    submittingComment.value = false
  }
}

async function vote(value: number) {
  if (!user.value) {
    toast.error(t('auth.loginRequired'))
    return
  }
  try {
    // Fetch current user's votes via userPool — server guarantees only their own are returned
    const {data: myVotes} = await client.models.Vote.list({
      filter: {storeId: {eq: storeId}},
      authMode: 'userPool'
    })
    const hadSameVote = myVotes.some(v => v.value === value)

    // Delete all existing votes from this user (cleans up any stale duplicates too)
    await Promise.all(myVotes.map(v => client.models.Vote.delete({id: v.id}, {authMode: 'userPool'})))

    if (hadSameVote) {
      // Same direction clicked again = toggle off
      myVote.value = null
    } else {
      const {data: newVote} = await client.models.Vote.create({value, storeId}, {authMode: 'userPool'})
      myVote.value = newVote
      toast.success(t('stores.voteSuccess'))
    }

    // Refresh the full vote list for an accurate count
    const {data: freshVotes} = await client.models.Vote.list({filter: {storeId: {eq: storeId}}})
    votes.value = freshVotes
  } catch (err: any) {
    console.error(err)
    toast.error(t('stores.voteFailed') + ': ' + (err.message || ''))
  }
}

onMounted(fetchData)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <CenteredSpinner v-if="loading" :size="64"/>

    <template v-else-if="store">
      <!-- Top bar: back button + title + admin actions -->
      <div class="d-flex align-center flex-wrap gap-4 mb-5">
        <v-btn
            class="mr-1"
            density="comfortable"
            icon="mdi-arrow-left"
            to="/stores"
            variant="text"
        />
        <h1 class="text-h4 font-weight-black flex-grow-1">{{ store.name }}</h1>
        <template v-if="canEdit(store.owner)">
          <ConfirmDialog :message="t('stores.deleteConfirm')" @confirm="deleteStore">
            <template #activator="{props: dp}">
              <v-btn class="text-none" color="error" prepend-icon="mdi-delete" rounded="xl" v-bind="dp" variant="text">
                {{ t('common.delete') }}
              </v-btn>
            </template>
          </ConfirmDialog>
        </template>
      </div>

      <v-row justify="center">
        <v-col cols="12" md="10">

          <!-- Store card: Reddit-style vote column + content -->
          <v-card class="glass-card mb-6 overflow-hidden" elevation="0">
            <div class="d-flex">

              <!-- Vote column -->
              <div class="vote-column d-flex flex-column align-center justify-start pa-4 gap-1">
                <v-btn
                    :color="myVote?.value === 1 ? 'success' : undefined"
                    :variant="myVote?.value === 1 ? 'tonal' : 'plain'"
                    density="comfortable"
                    icon
                    @click="vote(1)"
                >
                  <v-icon size="22">mdi-arrow-up-bold</v-icon>
                </v-btn>
                <span
                    :class="voteCount > 0 ? 'text-success' : voteCount < 0 ? 'text-error' : 'text-medium-emphasis'"
                    class="text-h6 font-weight-black text-center vote-score"
                >{{ voteCount }}</span>
                <v-btn
                    :color="myVote?.value === -1 ? 'error' : undefined"
                    :variant="myVote?.value === -1 ? 'tonal' : 'plain'"
                    density="comfortable"
                    icon
                    @click="vote(-1)"
                >
                  <v-icon size="22">mdi-arrow-down-bold</v-icon>
                </v-btn>
              </div>

              <!-- Main content -->
              <div class="flex-grow-1 pa-6 pl-4 min-w-0">
                <!-- URL with favicon -->
                <a
                    :href="store.url || undefined"
                    class="d-flex align-center text-primary text-decoration-none mb-3"
                    style="gap: 12px"
                    target="_blank"
                >
                  <span class="d-flex align-center gap-2">
                    <img
                        v-if="store.faviconUrl"
                        :alt="store.name ?? ''"
                        :src="store.faviconUrl"
                        style="width:16px;height:16px;object-fit:contain;border-radius:3px;flex-shrink:0"
                        @error="($event.target as HTMLImageElement).style.display = 'none'"
                    />
                    <v-icon v-else color="primary" size="16">mdi-web</v-icon>
                    <span class="text-body-2">{{ store.url }}</span>
                  </span>
                  <v-icon class="ml-1" size="13">mdi-open-in-new</v-icon>
                </a>

                <!-- Added by -->
                <div v-if="storeOwnerProfile" class="text-body-2 text-medium-emphasis mb-4">
                  {{ t('common.addedBy') }}
                  <router-link
                      v-if="storeOwnerProfile.username"
                      :to="`/profile/@${storeOwnerProfile.username}`"
                      class="text-primary font-weight-bold text-decoration-none"
                  >{{ storeOwnerProfile.nickname }}
                  </router-link>
                  <span v-else class="font-weight-bold">{{ storeOwnerProfile.nickname }}</span>
                </div>

                <!-- Description -->
                <p v-if="store.description" class="text-body-1 text-medium-emphasis mb-6" style="line-height:1.8">
                  {{ store.description }}
                </p>

                <!-- Screenshot preview — shown small, below description -->
                <div v-if="store.screenshotKey" class="mt-2">
                  <div class="text-caption text-medium-emphasis mb-1 d-flex align-center gap-1">
                    <v-icon size="12">mdi-image-outline</v-icon>
                    Website preview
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
                        <v-icon class="mr-2" size="18">mdi-image-broken-variant</v-icon>
                        Preview unavailable
                      </div>
                    </template>
                  </v-img>
                </div>
              </div>
            </div>
          </v-card>

          <!-- Comments card -->
          <v-card class="glass-card" elevation="0">
            <v-card-title class="pa-8 pb-4 text-h5 font-weight-bold">
              {{ t('comments.title') }} ({{ comments.length }})
            </v-card-title>
            <v-card-text class="pa-8 pt-0">
              <!-- Comment form — only for logged-in users -->
              <template v-if="user">
                <v-textarea
                    v-model="commentContent"
                    :label="t('comments.placeholder')"
                    class="mb-4"
                    hide-details
                    rounded="xl"
                    rows="3"
                    variant="outlined"
                />
                <v-btn
                    :disabled="!commentContent"
                    :loading="submittingComment"
                    class="text-none px-6"
                    color="primary"
                    rounded="xl"
                    variant="flat"
                    @click="addComment"
                >
                  {{ t('comments.post') }}
                </v-btn>
              </template>
              <div v-else class="text-medium-emphasis text-body-2 mb-6">
                <router-link class="text-primary font-weight-bold text-decoration-none" to="/login">
                  {{ t('auth.loginToComment') }}
                </router-link>
              </div>

              <v-list class="mt-8 bg-transparent">
                <v-list-item
                    v-for="comment in comments"
                    :key="comment.id"
                    class="pa-4 mb-4 glass-card border-opacity-25"
                    rounded="xl"
                >
                  <div class="d-flex align-center mb-2">
                    <component
                        :is="comment.profile?.username ? 'router-link' : 'span'"
                        :to="comment.profile?.username ? `/profile/@${comment.profile.username}` : undefined"
                        class="d-flex align-center text-decoration-none"
                    >
                      <UserAvatar :profile="comment.profile ?? null" class="mr-2" size="32"/>
                      <span :class="comment.profile?.username ? 'text-primary' : ''" class="font-weight-bold">
                        {{ comment.profile?.nickname || comment.profile?.username || t('comments.anonymous') }}
                      </span>
                    </component>
                    <v-spacer/>
                    <span class="text-caption text-medium-emphasis">
                      {{ new Date(comment.createdAt).toLocaleString('en-GB') }}
                    </span>
                  </div>
                  <div class="text-body-1">{{ comment.content }}</div>
                </v-list-item>
                <EmptyState v-if="comments.length === 0" :title="t('comments.noComments')"
                            icon="mdi-comment-off-outline"/>
              </v-list>
            </v-card-text>
          </v-card>

        </v-col>
      </v-row>
    </template>

    <v-alert v-else type="error" variant="tonal">{{ t('stores.notFound') }}</v-alert>
  </v-container>
</template>

<style scoped>
.vote-column {
  min-width: 64px;
  border-right: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.vote-score {
  min-width: 2ch;
  font-size: 1rem !important;
  line-height: 1.5;
}
</style>

