<script setup lang="ts">
import {computed, onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import type {Schema} from '../../../amplify/data/resource.ts'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useToastStore} from '../../stores/toast'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import {getAssetUrl} from '../../utils/assetUrl'
import {useProfileCache} from '../../composables/useProfileCache'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import CenteredSpinner from '../../components/feedback/CenteredSpinner.vue'
import ConfirmDialog from '../../components/ui/ConfirmDialog.vue'
import CommentSection from '../../modules/comments/components/CommentSection.vue'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {user, isAdmin} = useAuth()
const storeId = (route.params as any).id as string

const store = ref<Schema['Store']['type'] | null>(null)
const storeOwnerId = computed(() => store.value?.owner ?? null)
const {profile: storeOwnerProfile} = useProfileCache(storeOwnerId)
const votes = ref<Schema['Vote']['type'][]>([])
const myVote = ref<Schema['Vote']['type'] | null>(null)
const loading = ref(true)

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
    if (store.value?.name) breadcrumbs.value[2].title = store.value.name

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
            icon="mdi:arrow-left"
            to="/stores"
            variant="text"
        />
        <h1 class="text-h4 font-weight-black flex-grow-1">{{ store.name }}</h1>
        <template v-if="canEdit(store.owner)">
          <ConfirmDialog :message="t('stores.deleteConfirm')" @confirm="deleteStore">
            <template #activator="{props: dp}">
              <v-btn class="text-none" color="error" prepend-icon="mdi:delete" rounded="xl" v-bind="dp" variant="text">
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
                  <v-icon size="22">mdi:arrow-up-bold</v-icon>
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
                  <v-icon size="22">mdi:arrow-down-bold</v-icon>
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
                      <v-icon v-else color="primary" size="16">mdi:web</v-icon>
                      <span class="text-body-2 text-truncate">{{ store.url }}</span>
                    </span>
                    <v-icon size="13" style="flex-shrink:0">mdi:open-in-new</v-icon>
                  </a>

                  <!-- Added by — right-aligned -->
                  <div v-if="storeOwnerProfile" class="text-caption text-medium-emphasis ml-auto" style="white-space:nowrap">
                    {{ t('common.addedBy') }}
                    <router-link
                        v-if="storeOwnerProfile.username"
                        :to="`/profile/@${storeOwnerProfile.username}`"
                        class="text-primary font-weight-medium text-decoration-none"
                    >{{ storeOwnerProfile.nickname || storeOwnerProfile.username }}
                    </router-link>
                    <span v-else class="font-weight-medium">{{
                        storeOwnerProfile.nickname || storeOwnerProfile.username
                      }}</span>
                  </div>
                </div>

                <!-- Description -->
                <p v-if="store.description" class="text-body-1 text-medium-emphasis mb-6" style="line-height:1.8">
                  {{ store.description }}
                </p>

                <!-- Screenshot preview — shown small, below description -->
                <div v-if="store.screenshotKey" class="mt-2">
                  <div class="text-caption text-medium-emphasis mb-1 d-flex align-center gap-1">
                    <v-icon size="12">mdi:image-outline</v-icon>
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
                        <v-icon class="mr-2" size="18">mdi:image-broken-variant</v-icon>
                        Preview unavailable
                      </div>
                    </template>
                  </v-img>
                </div>
              </div>
            </div>
          </v-card>

          <!-- Comments -->
          <CommentSection
              :parent-id="storeId"
              :parent-label="store?.name ?? undefined"
              enable-audit
              parent-field="storeId"
          />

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

