<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import type {Schema} from '../../../amplify/data/resource.ts'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useToastStore} from '../../stores/toast'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../../components/AppBreadcrumbs.vue'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const { user, isAdmin } = useAuth()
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

    const { data: comms } = await client.models.Comment.list({
      filter: {storeId: {eq: storeId}}
    })

    const commentsWithProfiles = await Promise.all(comms.map(async (c) => {
      if (c.owner) {
        const {data: p} = await client.models.Profile.get({userId: c.owner})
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
  if (!confirm(t('stores.deleteConfirm'))) return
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
  submittingComment.value = true
  try {
    const { data } = await client.models.Comment.create({
      content: commentContent.value,
      storeId: storeId
    }, { authMode: 'userPool' })
    if (data) comments.value.unshift(data)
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
  try {
    await client.models.Vote.create({value, storeId: storeId}, {authMode: 'userPool'})
    const {data: vts} = await client.models.Vote.list({filter: {storeId: {eq: storeId}}})
    votes.value = vts
    toast.success(t('stores.voteSuccess'))
  } catch (err: any) {
    console.error(err)
    toast.error(t('stores.voteFailed') + ': ' + (err.message || ''))
  }
}

const voteCount = () => votes.value.reduce((acc: number, v: Schema['Vote']['type']) => acc + (v.value || 0), 0)

onMounted(fetchData)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="loading" class="d-flex justify-center pa-12">
      <v-progress-circular indeterminate color="primary" size="64"></v-progress-circular>
    </div>

    <v-row v-else-if="store" justify="center">
      <v-col cols="12" md="10">
        <v-card class="glass-card mb-8 overflow-hidden" elevation="0">
          <div class="pa-8">
            <div class="d-flex align-center flex-wrap gap-4 mb-2">
              <h1 class="text-h3 font-weight-black">{{ store.name }}</h1>
              <v-chip color="primary" variant="tonal" rounded="lg" class="font-weight-bold">
                {{ voteCount() }} {{ t('stores.votes') }}
              </v-chip>
            </div>

            <div v-if="storeOwnerProfile" class="text-subtitle-1 text-medium-emphasis mb-4">
              {{ t('common.addedBy') }} <span class="text-primary font-weight-bold">{{ storeOwnerProfile.nickname }}</span>
            </div>

            <a :href="store.url || undefined" class="text-h6 text-primary text-decoration-none d-flex align-center mb-6"
               target="_blank">
              {{ store.url }}
              <v-icon size="small" class="ml-2">mdi-open-in-new</v-icon>
            </a>

            <p class="text-body-1 text-medium-emphasis mb-8" style="line-height: 1.8;">
              {{ store.description || t('common.noDescription') }}
            </p>

            <v-divider class="mb-6 opacity-25"></v-divider>

            <div class="d-flex align-center gap-4">
              <v-btn class="text-none px-6" color="success" prepend-icon="mdi-thumb-up" rounded="xl" variant="flat"
                     @click="vote(1)">
                {{ t('stores.upvote') }}
              </v-btn>
              <v-btn class="text-none px-6" color="error" prepend-icon="mdi-thumb-down" rounded="xl" variant="tonal"
                     @click="vote(-1)">
                {{ t('stores.downvote') }}
              </v-btn>
              <v-spacer></v-spacer>
              <v-btn class="text-none" prepend-icon="mdi-arrow-left" to="/stores" variant="text">
                {{ t('stores.backToList') }}
              </v-btn>
              <template v-if="canEdit(store.owner)">
                <v-divider vertical class="mx-2"></v-divider>
                <v-btn class="text-none" color="error" prepend-icon="mdi-delete" rounded="xl" variant="text"
                       @click="deleteStore">
                  {{ t('common.delete') }}
                </v-btn>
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
                  <v-avatar size="32" color="primary" variant="tonal" class="mr-2">
                    <span class="text-caption">{{ comment.profile?.nickname?.[0] || '?' }}</span>
                  </v-avatar>
                  <span class="font-weight-bold">{{ comment.profile?.nickname || 'Anonymous' }}</span>
                  <v-spacer></v-spacer>
                  <span class="text-caption text-medium-emphasis">
                    {{ new Date(comment.createdAt).toLocaleString('en-GB') }}
                  </span>
                </div>
                <div class="text-body-1">{{ comment.content }}</div>
              </v-list-item>
              <v-list-item v-if="comments.length === 0" class="text-center py-8">
                <v-list-item-title class="text-grey">{{ t('comments.noComments') }}</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-alert v-else type="error" variant="tonal">{{ t('stores.notFound') }}</v-alert>
  </v-container>
</template>
