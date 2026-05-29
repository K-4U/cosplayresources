<script setup lang="ts">
import {computed, onMounted, provide, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import type {Schema} from '../../../amplify/data/resource.ts'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useToastStore} from '../../stores/toast'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import {getAssetUrl} from '../../utils/assetUrl'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import CenteredSpinner from '../../components/feedback/CenteredSpinner.vue'
import ConfirmDialog from '../../components/ui/ConfirmDialog.vue'
import EmptyState from '../../components/feedback/EmptyState.vue'
import CommentEditor from '../../modules/resources/components/CommentEditor.vue'
import type {CommentWithMeta} from '../../modules/resources/components/CommentThread.vue'
import CommentThread from '../../modules/resources/components/CommentThread.vue'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {user, profile: currentUserProfile, isAdmin} = useAuth()
const storeId = (route.params as any).id as string

const store = ref<Schema['Store']['type'] | null>(null)
const storeOwnerProfile = ref<Schema['Profile']['type'] | null>(null)
const commentRoots = ref<CommentWithMeta[]>([])
const votes = ref<Schema['Vote']['type'][]>([])
const myVote = ref<Schema['Vote']['type'] | null>(null)
const loading = ref(true)
const submittingTop = ref(false)
const submittingReply = ref(false)
const activeReplyId = ref<string | null>(null)
const activeReplyContent = ref('')
const totalComments = ref(0)

// Provide to all CommentThread descendants
provide('submitReply', submitReply)
provide('activeReplyId', activeReplyId)
provide('activeReplyContent', activeReplyContent)
provide('submittingReply', submittingReply)
provide('onCommentDeleted', (id: string) => {
  removeFromTree(commentRoots.value, id)
  totalComments.value = Math.max(0, totalComments.value - 1)
})

const breadcrumbs = ref([
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: '...', disabled: true}
])

const voteCount = computed(() =>
    votes.value.reduce((acc: number, v: Schema['Vote']['type']) => acc + (v.value || 0), 0)
)

async function resolveProfile(owner: string | null | undefined): Promise<Schema['Profile']['type'] | null> {
  if (!owner) return null
  const candidates = [owner, ...owner.split('::')].filter(Boolean)
  for (const id of candidates) {
    const {data: p} = await client.models.Profile.get({userId: id})
    if (p) return p
  }
  for (const username of candidates) {
    const {data: found} = await client.models.Profile.list({filter: {username: {eq: username}}})
    if (found[0]) return found[0]
  }
  return null
}

async function loadAllComments(): Promise<Schema['Comment']['type'][]> {
  const all: Schema['Comment']['type'][] = []
  let token: string | null | undefined = undefined
  do {
    const opts: Record<string, unknown> = {filter: {storeId: {eq: storeId}}}
    if (token) opts.nextToken = token
    const {data, nextToken} = await client.models.Comment.list(opts as any)
    all.push(...data)
    token = nextToken
  } while (token)
  return all
}

function buildTree(flat: CommentWithMeta[]): CommentWithMeta[] {
  const map = new Map<string, CommentWithMeta>()
  flat.forEach(c => map.set(c.id, {...c, replies: []}))

  const roots: CommentWithMeta[] = []
  map.forEach(c => {
    if (c.parentCommentId && map.has(c.parentCommentId)) {
      map.get(c.parentCommentId)!.replies.push(c)
    } else {
      roots.push(c)
    }
  })

  // Roots: newest first; replies: oldest first (chronological thread order)
  roots.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  map.forEach(c => c.replies.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()))

  return roots
}

async function fetchData() {
  loading.value = true
  try {
    const res = await client.models.Store.get({id: storeId})
    store.value = res.data
    if (store.value?.name) breadcrumbs.value[2].title = store.value.name

    storeOwnerProfile.value = await resolveProfile(res.data?.owner)

    const rawComments = await loadAllComments()
    totalComments.value = rawComments.length

    // Deduplicate profile lookups — one request per unique owner
    const uniqueOwners = [...new Set(rawComments.map(c => c.owner).filter(Boolean) as string[])]
    const profileMap = new Map<string, Schema['Profile']['type'] | null>()
    await Promise.all(uniqueOwners.map(async (owner) => {
      profileMap.set(owner, await resolveProfile(owner))
    }))

    const withMeta: CommentWithMeta[] = rawComments.map(c => ({
      ...c,
      profile: c.owner ? (profileMap.get(c.owner) ?? null) : null,
      replies: [],
    }))

    commentRoots.value = buildTree(withMeta)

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

async function addTopComment(content: string) {
  if (!user.value) { toast.error(t('auth.loginRequired')); return }
  submittingTop.value = true
  try {
    const {data} = await client.models.Comment.create({content, storeId}, {authMode: 'userPool'})
    if (data) {
      const withMeta: CommentWithMeta = {
        ...data,
        profile: currentUserProfile.value ?? null,
        replies: [],
      }
      commentRoots.value.unshift(withMeta)
      totalComments.value++
    }
    toast.success(t('comments.postSuccess'))
  } catch (err: any) {
    console.error(err)
    toast.error(t('comments.postFailed') + ': ' + (err.message || ''))
  } finally {
    submittingTop.value = false
  }
}

async function submitReply(parentId: string, content: string) {
  if (!user.value) { toast.error(t('auth.loginRequired')); return }
  submittingReply.value = true
  try {
    const {data} = await client.models.Comment.create({
      content,
      storeId,
      parentCommentId: parentId,
    }, {authMode: 'userPool'})
    if (data) {
      // Insert reply in-place into the tree
      const reply: CommentWithMeta = {
        ...data,
        profile: currentUserProfile.value ?? null,
        replies: [],
      }
      insertReplyInTree(commentRoots.value, parentId, reply)
      totalComments.value++
    }
    toast.success(t('comments.postSuccess'))
  } catch (err: any) {
    console.error(err)
    toast.error(t('comments.postFailed') + ': ' + (err.message || ''))
  } finally {
    submittingReply.value = false
  }
}

function removeFromTree(nodes: CommentWithMeta[], id: string): boolean {
  const idx = nodes.findIndex(n => n.id === id)
  if (idx !== -1) {
    nodes.splice(idx, 1);
    return true
  }
  return nodes.some(n => removeFromTree(n.replies, id))
}

function insertReplyInTree(nodes: CommentWithMeta[], parentId: string, reply: CommentWithMeta): boolean {
  for (const node of nodes) {
    if (node.id === parentId) {
      node.replies.push(reply)
      return true
    }
    if (insertReplyInTree(node.replies, parentId, reply)) return true
  }
  return false
}

async function vote(value: number) {
  if (!user.value) { toast.error(t('auth.loginRequired')); return }
  try {
    const {data: myVotes} = await client.models.Vote.list({
      filter: {storeId: {eq: storeId}},
      authMode: 'userPool'
    })
    const hadSameVote = myVotes.some(v => v.value === value)
    await Promise.all(myVotes.map(v => client.models.Vote.delete({id: v.id}, {authMode: 'userPool'})))

    if (hadSameVote) {
      myVote.value = null
    } else {
      const {data: newVote} = await client.models.Vote.create({value, storeId}, {authMode: 'userPool'})
      myVote.value = newVote
    }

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
                <!-- URL row + "Added by" on right -->
                <div class="d-flex align-center flex-wrap gap-3 mb-4">
                  <a
                      :href="store.url || undefined"
                      class="d-flex align-center text-primary text-decoration-none"
                      style="gap: 8px; min-width: 0; flex: 1"
                      target="_blank"
                  >
                    <span class="d-flex align-center gap-2" style="min-width:0">
                      <img
                          v-if="store.faviconUrl"
                          :alt="store.name ?? ''"
                          :src="store.faviconUrl"
                          style="width:16px;height:16px;object-fit:contain;border-radius:3px;flex-shrink:0"
                          @error="($event.target as HTMLImageElement).style.display = 'none'"
                      />
                      <v-icon v-else color="primary" size="16">mdi-web</v-icon>
                      <span class="text-body-2 text-truncate">{{ store.url }}</span>
                    </span>
                    <v-icon size="13" style="flex-shrink:0">mdi-open-in-new</v-icon>
                  </a>

                  <!-- Added by — right-aligned -->
                  <div v-if="storeOwnerProfile" class="text-caption text-medium-emphasis ml-auto" style="white-space:nowrap">
                    {{ t('common.addedBy') }}
                    <router-link
                        v-if="storeOwnerProfile.username"
                        :to="`/profile/@${storeOwnerProfile.username}`"
                        class="text-primary font-weight-medium text-decoration-none"
                    >{{ storeOwnerProfile.nickname }}
                    </router-link>
                    <span v-else class="font-weight-medium">{{ storeOwnerProfile.nickname }}</span>
                  </div>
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
              {{ t('comments.title') }} ({{ totalComments }})
            </v-card-title>
            <v-card-text class="pa-8 pt-0">
              <!-- Top-level comment editor — only for logged-in users -->
              <template v-if="user">
                <CommentEditor
                    :loading="submittingTop"
                    class="mb-6"
                    @submit="addTopComment"
                />
              </template>
              <div v-else class="text-medium-emphasis text-body-2 mb-6">
                <router-link class="text-primary font-weight-bold text-decoration-none" to="/login">
                  {{ t('auth.loginToComment') }}
                </router-link>
              </div>

              <div class="d-flex flex-column gap-4 mt-4">
                <CommentThread
                    v-for="root in commentRoots"
                    :key="root.id"
                    :comment="root"
                />
                <EmptyState v-if="commentRoots.length === 0" :title="t('comments.noComments')"
                            icon="mdi-comment-off-outline"/>
              </div>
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

