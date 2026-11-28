<script lang="ts" setup>
import {computed, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

const props = defineProps<{ tipId: string }>()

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
    const allVotes: VoteRecord[] = []
    let nextToken: string | null | undefined = undefined

    do {
      const response: { data?: VoteRecord[]; nextToken?: string | null } = await (client.models.Vote as any).list({
        filter: {tipId: {eq: props.tipId}},
        nextToken,
      })
      allVotes.push(...(response.data ?? []))
      nextToken = response.nextToken
    } while (nextToken)

    votes.value = allVotes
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
    if (myVote.value?.value === value) {
      await client.models.Vote.delete({id: myVote.value.id}, {authMode: 'userPool'})
    } else if (myVote.value) {
      await client.models.Vote.update({id: myVote.value.id, value}, {authMode: 'userPool'})
    } else {
      await (client.models.Vote as any).create({value, tipId: props.tipId}, {authMode: 'userPool'})
    }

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
          :loading="loading || (submitting && myVote?.value === 1)"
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
          :loading="loading || (submitting && myVote?.value === -1)"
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
        to="/login"
    >
      <v-icon size="14">mdi:lock-outline</v-icon>
      {{ t('tips.signInToVote') }}
    </router-link>
  </div>
</template>
