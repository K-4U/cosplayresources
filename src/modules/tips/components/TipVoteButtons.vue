<script lang="ts" setup>
import {computed, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute} from 'vue-router'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'
import {changeOwnVote, loadAllVotes} from '@/modules/comments/votes'

const route = useRoute()
const props = defineProps<{ tipId: string }>()
const emit = defineEmits<{changed: []}>()

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const {user} = useAuth()

type VoteRecord = Schema['Vote']['type'] & {
  tipId?: string | null
  owner?: string | null
  value?: number | null
}

const votes = ref<VoteRecord[]>([])
const loading = ref(false)
const submitting = ref(false)

const workedCount = computed(() => votes.value.filter(v => v.value === 1).length)
const didntWorkCount = computed(() => votes.value.filter(v => v.value === -1).length)
const myVote = computed(() => votes.value.find(v => v.owner === user.value?.userId) ?? null)

async function loadVotes() {
  loading.value = true
  try {
    votes.value = await loadAllVotes(nextToken => client.models.Vote.listVoteByTipId({tipId: props.tipId}, {nextToken, authMode: 'apiKey'}))
  } catch (error) {
    captureHandledError(error, {context: 'TipVoteButtons.load'})
    console.error('Failed to load tip votes:', error)
  } finally {
    loading.value = false
  }
}

async function vote(value: 1 | -1) {
  if (!user.value || submitting.value) return

  submitting.value = true
  try {
    const currentVotes = await loadAllVotes(nextToken => client.models.Vote.listVoteByTipId({tipId: props.tipId}, {nextToken, authMode: 'apiKey'}))
    await changeOwnVote(currentVotes, user.value.userId, value, {
      remove: id => client.models.Vote.delete({id}),
      update: (id, value) => client.models.Vote.update({id, value}),
      create: value => client.models.Vote.create({value, tipId: props.tipId}),
    })
    emit('changed')
    await loadVotes()
  } catch (error: any) {
    captureHandledError(error, {context: 'TipVoteButtons.submit'})
    console.error(error)
    toast.error(error?.message ?? t('common.error'))
  } finally {
    submitting.value = false
  }
}

onMounted(loadVotes)
watch(() => props.tipId, loadVotes)
</script>

<template>
  <div>
    <div class="flex flex-wrap gap-3">
      <v-btn
          :disabled="!user || submitting"
          :aria-pressed="myVote?.value === 1"
          :loading="loading || (submitting && myVote?.value === 1)"
          :variant="myVote?.value === 1 ? 'flat' : 'tonal'"
          class="grow"
          color="success"
          @click="vote(1)"
      >
        <template #prepend>
          <v-icon>mdi:check-circle-outline</v-icon>
        </template>
        {{ t('tips.workedForMe') }} ({{ workedCount }})
      </v-btn>

      <v-btn
          :disabled="!user || submitting"
          :aria-pressed="myVote?.value === -1"
          :loading="loading || (submitting && myVote?.value === -1)"
          :variant="myVote?.value === -1 ? 'flat' : 'tonal'"
          class="grow"
          color="error"
          @click="vote(-1)"
      >
        <template #prepend>
          <v-icon>mdi:close-circle-outline</v-icon>
        </template>
        {{ t('tips.didNotWork') }} ({{ didntWorkCount }})
      </v-btn>
    </div>

    <router-link
        v-if="!user"
        class="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-primary no-underline hover:underline"
        :to="{path: '/login', query: {redirect: route.fullPath}}"
    >
      <v-icon size="14">mdi:lock-outline</v-icon>
      {{ t('tips.signInToVote') }}
    </router-link>
  </div>
</template>
