<script lang="ts" setup>
// @level L0-Page
definePage({
  meta: {
    titleKey: 'admin.invites.title',
    action: 'admin',
    subject: 'User',
  },
})

import {computed, onMounted, ref, useTemplateRef} from 'vue'
import {useI18n} from 'vue-i18n'
import {formatInviteCode} from '@amplify/modules/users/invites/invite-code'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import InviteForm from '@/modules/users/components/invites/InviteForm.vue'
import InviteRow from '@/modules/users/components/invites/InviteRow.vue'
import {type Invite, useInviteAdmin} from '@/modules/users/composables/useInviteAdmin'
import {useToastStore} from '@/stores/toast'

const {t} = useI18n()
const toast = useToastStore()
const {invites, loading, loadFailed, load, create, revoke} = useInviteAdmin()
const creating = ref(false)
const revokingCode = ref<string | null>(null)
const form = useTemplateRef<{clear: () => void}>('form')
const createdCode = ref<string | null>(null)

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.invites.breadcrumb'), disabled: true},
])

async function handleCreate(note: string) {
  creating.value = true
  const invite = await create(note)
  creating.value = false
  if (!invite) {
    toast.error(t('admin.invites.failed'))
    return
  }
  form.value?.clear()
  toast.success(t('admin.invites.create.done'))
  createdCode.value = invite.code
}

async function handleRevoke(invite: Invite) {
  revokingCode.value = invite.code
  const result = await revoke(invite)
  revokingCode.value = null
  const code = formatInviteCode(invite.code)
  if (result === 'revoked') toast.success(t('admin.invites.revoked', {code}))
  else toast.error(result === 'used' ? t('admin.invites.revokeUsed', {code}) : t('admin.invites.failed'))
}

onMounted(load)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-[28px] leading-9 font-heading mb-2">{{ t('admin.invites.title') }}</h1>
    <p class="mt-0 mb-6 max-w-[70ch] text-medium-emphasis">{{ t('admin.invites.intro') }}</p>

    <InviteForm ref="form" :loading="creating" class="mb-8" @create="handleCreate"/>

    <CenteredSpinner v-if="loading && !invites.length"/>
    <v-alert v-else-if="loadFailed" type="error" variant="tonal">
      {{ t('admin.invites.loadFailed') }}
      <template #append>
        <v-btn prepend-icon="mdi:refresh" size="small" @click="load">{{ t('admin.invites.retry') }}</v-btn>
      </template>
    </v-alert>
    <v-card v-else>
      <h2 class="m-0 border-b border-line px-6 py-4 text-xl font-heading font-bold">{{ t('admin.invites.list') }}</h2>
      <p v-if="!invites.length" class="m-0 px-6 py-8 text-medium-emphasis">{{ t('admin.invites.empty') }}</p>
      <ul v-else class="m-0 list-none divide-y divide-line p-0">
        <InviteRow
            v-for="invite in invites"
            :key="invite.code"
            :invite="invite"
            :just-created="createdCode === invite.code"
            :revoking="revokingCode === invite.code"
            @revoke="handleRevoke(invite)"
        />
      </ul>
    </v-card>
  </v-container>
</template>
