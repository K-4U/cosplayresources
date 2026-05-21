<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {useRoute} from 'vue-router'
import {generateClient} from 'aws-amplify/data'
import type {Schema} from '../../../amplify/data/resource'

const client = generateClient<Schema>()
const route = useRoute()
const resourceId = (route.params as any).id as string

const resource = ref<Schema['Resource']['type'] | null>(null)
const comments = ref<Schema['Comment']['type'][]>([])
const votes = ref<Schema['Vote']['type'][]>([])
const loading = ref(true)
const commentContent = ref('')
const submittingComment = ref(false)

async function fetchData() {
  loading.value = true
  try {
    const res = await client.models.Resource.get({ id: resourceId })
    resource.value = res.data

    const { data: comms } = await client.models.Comment.list({
      filter: { resourceId: { eq: resourceId } }
    })
    comments.value = comms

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

async function addComment() {
  if (!commentContent.value) return
  submittingComment.value = true
  try {
    const { data } = await client.models.Comment.create({
      content: commentContent.value,
      resourceId: resourceId
    })
    if (data) comments.value.unshift(data)
    commentContent.value = ''
  } catch (err) {
    console.error(err)
  } finally {
    submittingComment.value = false
  }
}

async function vote(value: number) {
  try {
    await client.models.Vote.create({
      value,
      resourceId: resourceId
    })
    // Re-fetch votes or update locally
    const { data: vts } = await client.models.Vote.list({
      filter: { resourceId: { eq: resourceId } }
    })
    votes.value = vts
  } catch (err) {
    console.error(err)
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

    <v-row v-else-if="resource">
      <v-col cols="12" md="8">
        <v-card class="mb-6">
          <v-card-title class="text-h4 pa-6">
            {{ resource.name }}
            <v-chip class="ml-4" color="secondary" variant="outlined">{{ voteCount() }} Votes</v-chip>
          </v-card-title>
          <v-card-subtitle class="px-6 text-h6">
            <a :href="resource.url || undefined" target="_blank">{{ resource.url }}</a>
          </v-card-subtitle>
          <v-card-text class="pa-6 text-body-1">
            {{ resource.description || 'No description provided.' }}
          </v-card-text>
          <v-divider></v-divider>
          <v-card-actions class="pa-4">
            <v-btn
              prepend-icon="mdi-thumb-up"
              color="success"
              variant="tonal"
              @click="vote(1)"
            >Upvote</v-btn>
            <v-btn
              prepend-icon="mdi-thumb-down"
              color="error"
              variant="tonal"
              @click="vote(-1)"
            >Downvote</v-btn>
            <v-spacer></v-spacer>
            <v-btn variant="text" to="/resources">Back to list</v-btn>
          </v-card-actions>
        </v-card>

        <v-card>
          <v-card-title class="pa-6">Comments ({{ comments.length }})</v-card-title>
          <v-card-text class="px-6">
            <v-textarea
              v-model="commentContent"
              label="Add a comment"
              variant="outlined"
              rows="3"
              hide-details
              class="mb-4"
            ></v-textarea>
            <v-btn
              color="primary"
              :loading="submittingComment"
              :disabled="!commentContent"
              @click="addComment"
            >Post Comment</v-btn>

            <v-list class="mt-6">
              <v-list-item
                v-for="comment in comments"
                :key="comment.id"
                class="px-0 py-4 border-b"
              >
                <v-list-item-title class="text-wrap">
                  {{ comment.content }}
                </v-list-item-title>
                <v-list-item-subtitle class="mt-1">
                  Posted on {{ new Date(comment.createdAt).toLocaleString() }}
                </v-list-item-subtitle>
              </v-list-item>
              <v-list-item v-if="comments.length === 0">
                <v-list-item-title class="text-center text-grey">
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
