<script setup lang="ts">
definePage({
  meta: {
    titleKey: 'admin.users.title',
    action: 'admin',
    subject: 'User',
    adminCard: {
      icon: 'mdi:account-group',
      title: 'User Management',
      description: 'Manage users, roles and group assignments'
    }
  }
})
import {onMounted, ref} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {useI18n} from 'vue-i18n'
import {useToastStore} from '@/stores/toast'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useAuth} from '@/modules/users/composables/useAuth'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const users = ref<Schema['Profile']['type'][]>([])
const loading = ref(true)
const togglingId = ref<string | null>(null)
const resettingId = ref<string | null>(null)
const {user: currentUser} = useAuth()

// Group membership sets keyed by groupName, values are sets of userId (Cognito sub)
const groupMembers = ref<Record<string, Set<string>>>({Moderator: new Set()})

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.users.breadcrumb'), disabled: true}
]

async function fetchUsers() {
  loading.value = true
  try {
    const [{data: profiles}, moderators] = await Promise.all([
      client.models.Profile.list({}),
      (client as any).queries.listGroupMembers({groupName: 'Moderator'}, {authMode: 'userPool'}),
    ])
    users.value = profiles
    groupMembers.value.Moderator = new Set(moderators.data ?? [])
  } catch (err) {
    captureHandledError(err, { context: 'UsersAdmin.load' })
    console.error('Fetch users error:', err)
  } finally {
    loading.value = false
  }
}

function isInGroup(userId: string, groupName: string): boolean {
  return groupMembers.value[groupName]?.has(userId) ?? false
}

async function setGroup(user: Schema['Profile']['type'], groupName: string, inGroup: boolean) {
  togglingId.value = `${user.userId}-${groupName}`
  try {
    const result = await (client as any).mutations.setUserGroup(
        {userId: user.userId, groupName, inGroup},
        {authMode: 'userPool'}
    )
    // The gateway reports a refusal and hands it back instead of throwing: a refused promotion must not look done.
    const refusal = result?.errors?.[0]?.message as string | undefined
    if (refusal) {
      toast.error(refusal.includes('MFA_REQUIRED')
          ? t('admin.users.mfaRequired', {label: user.nickname || user.username || user.userId})
          : `${t('admin.users.updateFailed', {groupName: groupName === 'Moderator' ? t('admin.users.column.moderator') : groupName})}: ${refusal}`)
      return
    }
    // Update local state
    const members = groupMembers.value[groupName] ?? new Set<string>()
    if (inGroup) members.add(user.userId); else members.delete(user.userId)
    groupMembers.value[groupName] = members

    const label = user.nickname || user.username || user.userId
    const groupLabel = groupName === 'Moderator' ? t('admin.users.column.moderator') : groupName
    toast.success(inGroup
        ? t('admin.users.addedToGroup', {label, groupName: groupLabel})
        : t('admin.users.removedFromGroup', {label, groupName: groupLabel}))
  } catch (err: any) {
    captureHandledError(err, { context: 'UsersAdmin.toggleGroup' })
    console.error(err)
    const groupLabel = groupName === 'Moderator' ? t('admin.users.column.moderator') : groupName
    toast.error(`${t('admin.users.updateFailed', {groupName: groupLabel})}: ${err.message || ''}`)
  } finally {
    togglingId.value = null
  }
}

async function resetMfa(user: Schema['Profile']['type']) {
  resettingId.value = user.userId
  const label = user.nickname || user.username || user.userId
  try {
    const {data, errors} = await (client as any).mutations.resetUserMfa({userId: user.userId}, {authMode: 'userPool'})
    if (errors?.length || !data) {
      toast.error(t('admin.users.mfaResetFailed', {label}))
    } else if (!data.success) {
      toast.error(data.reason === 'NO_MFA' ? t('admin.users.mfaResetNone', {label}) : t('admin.users.mfaResetFailed', {label}))
    } else {
      // A reset takes the staff role with it (the Lambda enforces the rule): mirror that in the switch.
      groupMembers.value.Moderator?.delete(user.userId)
      toast.success(t('admin.users.mfaResetDone', {label}))
    }
  } catch (err) {
    captureHandledError(err, {context: 'UsersAdmin.resetMfa'})
    toast.error(t('admin.users.mfaResetFailed', {label}))
  } finally {
    resettingId.value = null
  }
}

onMounted(fetchUsers)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row>
      <v-col cols="12">
        <h1 class="text-[28px] leading-9 font-heading mb-6">{{ t('admin.users.title') }}</h1>

        <v-card :loading="loading" class="">
          <v-table>
            <thead>
              <tr>
                <th>{{ t('admin.users.column.name') }}</th>
                <th>{{ t('admin.users.column.pronouns') }}</th>
                <th>{{ t('admin.users.column.moderator') }}</th>
                <th>{{ t('admin.users.column.actions') }}</th>
              </tr>
            </thead>
            <tbody>
            <tr v-for="user in users" :key="user.userId">
              <td>
                <router-link
                    v-if="user.username"
                    :to="`/profile/@${user.username}`"
                    class="text-primary no-underline font-medium"
                >{{ user.nickname || user.username }}
                </router-link>
                <span v-else>{{ user.nickname }}</span>
              </td>
                <td>{{ user.pronouns }}</td>
                <td>
                  <v-switch
                      :aria-label="t('admin.users.moderatorSwitch', {label: user.nickname || user.username || user.userId})"
                      :loading="togglingId === `${user.userId}-Moderator`"
                      :model-value="isInGroup(user.userId, 'Moderator')"
                      color="primary"
                      density="compact"
                      hide-details
                      @update:model-value="val => setGroup(user, 'Moderator', !!val)"
                  />
                </td>
              <td>
                <ConfirmDialog
                    :confirm-label="t('admin.users.mfaResetConfirm')"
                    :loading="resettingId === user.userId"
                    :message="t('admin.users.mfaResetMessage', {label: user.nickname || user.username || user.userId})"
                    color="error"
                    confirm-icon="mdi:shield-refresh-outline"
                    @confirm="resetMfa(user)"
                >
                  <template #activator="{props: activatorProps}">
                    <v-btn
                        v-bind="activatorProps"
                        :aria-label="t('admin.users.mfaReset', {label: user.nickname || user.username || user.userId})"
                        :disabled="user.userId === currentUser?.userId"
                        :title="user.userId === currentUser?.userId ? t('admin.users.mfaResetSelf') : t('admin.users.mfaReset', {label: user.nickname || user.username || user.userId})"
                        icon="mdi:shield-refresh-outline"
                        variant="text"
                    />
                  </template>
                </ConfirmDialog>
                <v-btn variant="text" :title="t('admin.users.banUser')" color="error" icon="mdi:block-helper"/>
                </td>
              </tr>
            </tbody>
          </v-table>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
