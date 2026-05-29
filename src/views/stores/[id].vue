<script setup lang="ts">
import {computed, onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import type {Schema} from '../../../amplify/data/resource.ts'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useToastStore} from '../../stores/toast'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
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
const loading = ref(true)
const commentContent = ref('')
const submittingComment = ref(false)

const breadcrumbs = ref([
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: '...', disabled: true}
])

// The current user's vote on this store (if any)
const userVote = computed(() =>
    user.value
        ? (votes.value.find(v => v.owner?.startsWith(user.value!.userId)) ?? null)
        : null
)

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
      const {data: p} = await client.models.Profile.get({userId: res.data.owner})
      if (p) storeOwnerProfile.value = p
    }

    const {data: comms} = await client.models.Comment.list({
      filter: {storeId: {eq: storeId}}
    })

    const commentsWithProfiles = await Promise.all(comms.map(async (c) => {
      if (c.owner) {
        const ownerId = c.owner.includes('::') ? c.owner.split('::')[0] : c.owner
        const {data: p} = await client.models.Profile.get({userId: ownerId})
        return {...c, profile: p || undefined}
      }
      return c
    }))

    comments.value = commentsWithProfiles.sort((a: any, b: any) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )

    const {data: vts} = await client.models.Vote.list({filter: {storeId: {eq: storeId}}})
    votes.value = vts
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
      // Attach the current user's profile so the comment renders immediately with attribution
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
  const existing = userVote.value
  try {
    if (existing) {
      // Remove the previous vote
      await client.models.Vote.delete({id: existing.id}, {authMode: 'userPool'})
      votes.value = votes.value.filter(v => v.id !== existing.id)
      // Same direction = toggle off (done)
      if (existing.value === value) return
    }
    // Create new vote (first vote or direction change)
    const {data: newVote} = await client.models.Vote.create({value, storeId}, {authMode: 'userPool'})
    if (newVote) votes.value.push(newVote)
    toast.success(t('stores.voteSuccess'))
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

    <v-row v-else-if="store" justify="center">
      <v-col cols="12" md="10">
        <v-card class="glass-card mb-8 overflow-hidden" elevation="0">
          <div class="pa-8">
            <div class="d-flex align-center flex-wrap gap-4 mb-2">
              <h1 class="text-h3 font-weight-black">{{ store.name }}</h1>
              <v-chip color="primary" variant="tonal" rounded="lg" class="font-weight-bold">
                {{ voteCount }} {{ t('stores.votes') }}
              </v-chip>
            </div>

            <div v-if="storeOwnerProfile" class="text-subtitle-1 text-medium-emphasis mb-4">
              {{ t('common.addedBy') }}
              <router-link
                  v-if="storeOwnerProfile.username"
                  :to="`/profile/@${storeOwnerProfile.username}`"
                  class="text-primary font-weight-bold text-decoration-none"
              >{{ storeOwnerProfile.nickname }}
              </router-link>
              <span v-else class="text-primary font-weight-bold">{{ storeOwnerProfile.nickname }}</span>
            </div>

            <a :href="store.url || undefined" class="text-h6 text-primary text-decoration-none d-flex align-center gap-2 mb-6"
               target="_blank">
              <img
                  v-if="store.faviconUrl"
                  :src="store.faviconUrl"
                  :alt="store.name ?? ''"
                  style="width:20px;height:20px;object-fit:contain;border-radius:3px;flex-shrink:0"
                  @error="($event.target as HTMLImageElement).style.display = 'none'"
              />
              {{ store.url }}
              <v-icon size="small">mdi-open-in-new</v-icon>
            </a>

            <p class="text-body-1 text-medium-emphasis mb-8" style="line-height: 1.8;">
              {{ store.description || t('common.noDescription') }}
            </p>

            <v-divider class="mb-6 opacity-25"></v-divider>

            <div class="d-flex align-center gap-4">
              <v-btn
                  :variant="userVote?.value === 1 ? 'flat' : 'tonal'"
                  class="text-none px-6"
                  color="success"
                  prepend-icon="mdi-thumb-up"
                  rounded="xl"
                  @click="vote(1)"
              >
                {{ t('stores.upvote') }}
              </v-btn>
              <v-btn
                  :variant="userVote?.value === -1 ? 'flat' : 'tonal'"
                  class="text-none px-6"
                  color="error"
                  prepend-icon="mdi-thumb-down"
                  rounded="xl"
                  @click="vote(-1)"
              >
                {{ t('stores.downvote') }}
              </v-btn>
              <v-spacer></v-spacer>
              <v-btn class="text-none" prepend-icon="mdi-arrow-left" to="/stores" variant="text">
                {{ t('stores.backToList') }}
              </v-btn>
              <template v-if="canEdit(store.owner)">
                <v-divider vertical class="mx-2"></v-divider>
                <ConfirmDialog :message="t('stores.deleteConfirm')" @confirm="deleteStore">
                  <template #activator="{props: dp}">
                    <v-btn v-bind="dp" class="text-none" color="error" prepend-icon="mdi-delete" rounded="xl" variant="text">
                      {{ t('common.delete') }}
                    </v-btn>
                  </template>
                </ConfirmDialog>
              </template>
            </div>
          </div>
        </v-card>

        <v-card class="glass-card" elevation="0">
          <v-card-title class="pa-8 pb-4 text-h5 font-weight-bold">
            {{ t('comments.title') }} ({{ comments.length }})
          </v-card-title>
          <v-card-text class="pa-8 pt-0">
            <v-textarea
              v-model="commentContent"
              :label="t('comments.placeholder')"
              variant="outlined"
              rows="3"
              rounded="xl"
              hide-details
              class="mb-4"
            ></v-textarea>
            <v-btn
              color="primary"
              variant="flat"
              rounded="xl"
              :loading="submittingComment"
              :disabled="!commentContent"
              @click="addComment"
              class="text-none px-6"
            >
              {{ t('comments.post') }}
            </v-btn>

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
                      {{ comment.profile?.nickname || t('comments.anonymous') }}
                    </span>
                  </component>
                  <v-spacer></v-spacer>
                  <span class="text-caption text-medium-emphasis">
                    {{ new Date(comment.createdAt).toLocaleString('en-GB') }}
                  </span>
                </div>
                <div class="text-body-1">{{ comment.content }}</div>
              </v-list-item>
              <EmptyState v-if="comments.length === 0" icon="mdi-comment-off-outline" :title="t('comments.noComments')"/>
            </v-list>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-alert v-else type="error" variant="tonal">{{ t('stores.notFound') }}</v-alert>
  </v-container>
</template>

