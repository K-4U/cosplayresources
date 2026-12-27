<script lang="ts" setup>
import {computed, onMounted, useTemplateRef, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {formatInviteCode} from '@amplify/modules/users/invites/invite-code'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import {type Invite, inviteLink} from '@/modules/users/composables/useInviteAdmin'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'

const props = defineProps<{
  invite: Invite
  revoking: boolean
  /** Moves the focus to "Copy link": the next thing to do with a new invite. */
  justCreated?: boolean
}>()
const emit = defineEmits<{revoke: []}>()

const {t} = useI18n()
const toast = useToastStore()
const code = computed(() => formatInviteCode(props.invite.code))
const canShare = computed(() => props.invite.status === 'open')
const canRevoke = computed(() => props.invite.status === 'open' || props.invite.status === 'reserved')
const STATUS_COLORS: Record<string, string | undefined> = {open: 'success', reserved: 'warning', revoked: 'error'}

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(done)
  } catch (err) {
    captureHandledError(err, {context: 'InviteRow.copy'})
    toast.error(t('admin.invites.copyFailed'))
  }
}

const copyLinkButton = useTemplateRef<{$el: HTMLElement}>('copyLinkButton')
function focusWhenNew() {
  if (props.justCreated) copyLinkButton.value?.$el.focus()
}
onMounted(focusWhenNew)
watch(() => props.justCreated, focusWhenNew, {flush: 'post'})
</script>

<template>
  <li class="flex flex-col gap-3 px-6 py-4 md:flex-row md:items-center md:justify-between">
    <div class="min-w-0">
      <div class="flex flex-wrap items-center gap-3">
        <span class="font-mono text-base font-bold" :class="{'text-medium-emphasis line-through': invite.status === 'revoked'}">{{ code }}</span>
        <v-chip :color="STATUS_COLORS[invite.status]" size="small" variant="tonal">{{ t(`admin.invites.status.${invite.status}`) }}</v-chip>
      </div>
      <p v-if="invite.note" class="mt-1 mb-0 text-sm break-words">{{ invite.note }}</p>
      <p class="mt-1 mb-0 text-xs text-medium-emphasis">
        <template v-if="invite.status === 'used' && invite.username">
          <router-link :to="`/profile/@${invite.username}`" class="font-bold text-primary">{{ t('admin.invites.joined', {username: invite.username}) }}</router-link>
          {{ ' ' }}<RelativeDate :date="invite.usedAt"/>
        </template>
        <template v-else-if="invite.status === 'reserved' && invite.username">{{ t('admin.invites.signingUp', {username: invite.username}) }}</template>
        <RelativeDate v-else :date="invite.createdAt" :prefix="t('admin.invites.created')"/>
      </p>
    </div>

    <div v-if="canRevoke" class="flex flex-wrap gap-2 md:shrink-0">
      <template v-if="canShare">
        <v-btn
            ref="copyLinkButton"
            :aria-label="t('admin.invites.copyLinkFor', {code})"
            prepend-icon="mdi:link-variant"
            size="small"
            @click="copy(inviteLink(invite), t('admin.invites.linkCopied'))"
        >
          {{ t('admin.invites.copyLink') }}
        </v-btn>
        <v-btn
            :aria-label="t('admin.invites.copyCodeFor', {code})"
            prepend-icon="mdi:content-copy"
            size="small"
            variant="text"
            @click="copy(code, t('admin.invites.codeCopied'))"
        >
          {{ t('admin.invites.copyCode') }}
        </v-btn>
      </template>
      <ConfirmDialog
          :confirm-label="t('admin.invites.revoke')"
          :message="t('admin.invites.revokeMessage', {code})"
          confirm-icon="mdi:cancel"
          @confirm="emit('revoke')"
      >
        <template #activator="{props: activatorProps}">
          <v-btn
              v-bind="activatorProps"
              :aria-label="t('admin.invites.revokeFor', {code})"
              :loading="revoking"
              color="error"
              prepend-icon="mdi:cancel"
              size="small"
              variant="text"
          >
            {{ t('admin.invites.revoke') }}
          </v-btn>
        </template>
      </ConfirmDialog>
    </div>
  </li>
</template>
