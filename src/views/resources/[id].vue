<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {generateClient} from 'aws-amplify/data'
import type {Schema} from '../../../amplify/data/resource'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useToastStore} from '../../stores/toast'

const client = generateClient<Schema>()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const { user, isAdmin } = useAuth()
const resourceId = (route.params as any).id as string

const resource = ref<Schema['Resource']['type'] | null>(null)
const resourceOwnerProfile = ref<Schema['Profile']['type'] | null>(null)
const comments = ref<(Schema['Comment']['type'] & { profile?: Schema['Profile']['type'] })[]>([])
const votes = ref<Schema['Vote']['type'][]>([])
const loading = ref(true)
const commentContent = ref('')
const submittingComment = ref(false)

async function fetchData() {
  loading.value = true
  try {
    const res = await client.models.Resource.get({ id: resourceId })
    resource.value = res.data

    if (res.data?.owner) {
      const { data: p } = await client.models.Profile.list({
        filter: { userId: { eq: res.data.owner } }
      })
      if (p.length > 0) resourceOwnerProfile.value = p[0]
    }

    const { data: comms } = await client.models.Comment.list({
      filter: { resourceId: { eq: resourceId } }
    })
    
    // Fetch profiles for comments
    const commentsWithProfiles = await Promise.all(comms.map(async (c) => {
      if (c.owner) {
        const { data: p } = await client.models.Profile.list({
          filter: { userId: { eq: c.owner } }
        })
        return { ...c, profile: p[0] }
      }
      return c
    }))
    
    comments.value = commentsWithProfiles.sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

    const { data: vts } = await client.models.Vote.list({
      filter: { resourceId: { eq: resourceId } }
    })
    votes.value = vts
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
}

async function deleteResource() {
  if (!confirm('Are you sure you want to delete this resource?')) return
  try {
    await client.models.Resource.delete({ id: resourceId }, { authMode: 'userPool' })
    toast.success('Resource deleted successfully')
    router.push('/resources')
  } catch (err: any) {
    console.error(err)
    toast.error('Failed to delete resource: ' + (err.message || 'Unknown error'))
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
      resourceId: resourceId
    }, { authMode: 'userPool' })
    if (data) comments.value.unshift(data)
    commentContent.value = ''
    toast.success('Comment posted!')
  } catch (err: any) {
    console.error(err)
    toast.error('Failed to post comment: ' + (err.message || 'Unknown error'))
  } finally {
    submittingComment.value = false
  }
}

async function vote(value: number) {
  try {
    await client.models.Vote.create({
      value,
      resourceId: resourceId
    }, { authMode: 'userPool' })
    // Re-fetch votes or update locally
    const { data: vts } = await client.models.Vote.list({
      filter: { resourceId: { eq: resourceId } }
    })
    votes.value = vts
    toast.success('Vote recorded!')
  } catch (err: any) {
    console.error(err)
    toast.error('Failed to vote: ' + (err.message || 'Unknown error'))
  }
}

const voteCount = () => votes.value.reduce((acc: number, v: Schema['Vote']['type']) => acc + (v.value || 0), 0)

onMounted(fetchData)
</script>

<template>
  <v-container>
    <div v-if="loading" class="d-flex justify-center pa-12">
      <v-progress-circular indeterminate color="primary" size="64"></v-progress-circular>
    </div>

    <v-row v-else-if="resource" justify="center">
      <v-col cols="12" md="10">
        <v-card class="glass-card mb-8 overflow-hidden" elevation="0">
          <div class="pa-8">
            <div class="d-flex align-center flex-wrap gap-4 mb-2">
              <h1 class="text-h3 font-weight-black">{{ resource.name }}</h1>
              <v-chip color="primary" variant="tonal" rounded="lg" class="font-weight-bold">
                {{ voteCount() }} Votes
              </v-chip>
            </div>

            <div v-if="resourceOwnerProfile" class="text-subtitle-1 text-medium-emphasis mb-4">
              Added by <span class="text-primary font-weight-bold">{{ resourceOwnerProfile.name }}</span>
            </div>
            
            <a :href="resource.url || undefined" target="_blank" class="text-h6 text-primary text-decoration-none d-flex align-center mb-6">
              {{ resource.url }}
              <v-icon size="small" class="ml-2">mdi-open-in-new</v-icon>
            </a>

            <p class="text-body-1 text-medium-emphasis mb-8" style="line-height: 1.8;">
              {{ resource.description || 'No description provided.' }}
            </p>

            <v-divider class="mb-6 opacity-25"></v-divider>

            <div class="d-flex align-center gap-4">
              <v-btn
                prepend-icon="mdi-thumb-up"
                color="success"
                variant="flat"
                rounded="xl"
                @click="vote(1)"
                class="text-none px-6"
              >Upvote</v-btn>
              <v-btn
                prepend-icon="mdi-thumb-down"
                color="error"
                variant="tonal"
                rounded="xl"
                @click="vote(-1)"
                class="text-none px-6"
              >Downvote</v-btn>
              <v-spacer></v-spacer>
              <v-btn variant="text" to="/resources" prepend-icon="mdi-arrow-left" class="text-none">Back to list</v-btn>
              
              <template v-if="canEdit(resource.owner)">
                <v-divider vertical class="mx-2"></v-divider>
                <v-btn
                  prepend-icon="mdi-delete"
                  color="error"
                  variant="text"
                  rounded="xl"
                  @click="deleteResource"
                  class="text-none"
                >Delete</v-btn>
              </template>
            </div>
          </div>
        </v-card>

        <v-card class="glass-card" elevation="0">
          <v-card-title class="pa-8 pb-4 text-h5 font-weight-bold">Comments ({{ comments.length }})</v-card-title>
          <v-card-text class="pa-8 pt-0">
            <v-textarea
              v-model="commentContent"
              label="Add your thoughts..."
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
            >Post Comment</v-btn>

            <v-list class="mt-8 bg-transparent">
              <v-list-item
                v-for="comment in comments"
                :key="comment.id"
                class="pa-4 mb-4 glass-card border-opacity-25"
                rounded="xl"
              >
                <div class="d-flex align-center mb-2">
                  <v-avatar size="32" color="primary" variant="tonal" class="mr-2">
                    <span class="text-caption">{{ comment.profile?.name?.[0] || '?' }}</span>
                  </v-avatar>
                  <span class="font-weight-bold">{{ comment.profile?.name || 'Anonymous' }}</span>
                  <v-spacer></v-spacer>
                  <span class="text-caption text-medium-emphasis">
                    {{ new Date(comment.createdAt).toLocaleString() }}
                  </span>
                </div>
                <div class="text-body-1">
                  {{ comment.content }}
                </div>
              </v-list-item>
              <v-list-item v-if="comments.length === 0" class="text-center py-8">
                <v-list-item-title class="text-grey">
                  No comments yet. Be the first!
                </v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-alert v-else type="error" variant="tonal">Resource not found.</v-alert>
  </v-container>
</template>
