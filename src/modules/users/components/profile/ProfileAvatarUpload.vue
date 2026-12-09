<script lang="ts" setup>
import {ref} from 'vue'
import {fetchAuthSession} from 'aws-amplify/auth'
import {useStorage} from '@/composables/useStorage'
import {uploaderMetadata} from '@/utils/uploaderMetadata'
import {useI18n} from 'vue-i18n'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'
import {getAssetUrl} from '@/utils/assetUrl'
import AvatarCropDialog from '@/modules/users/components/AvatarCropDialog.vue'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'

defineProps<{
  userId: string
}>()

/** Storage path of the profile picture; changes as soon as an upload finishes. */
const profilePic = defineModel<string>({required: true})
const uploading = defineModel<boolean>('uploading', {default: false})

const {t} = useI18n()
const toast = useToastStore()
const fileInput = ref<HTMLInputElement | null>(null)
const photo = ref<File | null>(null)

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  photo.value = input.files?.[0] ?? null
  input.value = ''
}

async function upload(avatar: File) {
  uploading.value = true
  try {
    const {identityId} = await fetchAuthSession()
    if (!identityId) throw new Error('Missing identityId for upload path')

    const path = `profile-pics/${identityId}/${Date.now()}-${avatar.name}`
    await useStorage().upload({path, data: avatar, options: {contentType: avatar.type, metadata: await uploaderMetadata()}})

    profilePic.value = path
    toast.success(t('profile.avatar.success'))
  } catch (err) {
    captureHandledError(err, {context: 'ProfileEdit.uploadAvatar'})
    console.error('Upload error:', err)
    toast.error(t('profile.avatar.failed'))
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <div class="flex flex-col items-center gap-3">
    <UserAvatar :src="getAssetUrl(profilePic) || null" :user-id="userId" size="120"/>
    <v-btn :loading="uploading" prepend-icon="mdi:camera" size="small" @click="fileInput?.click()">
      {{ t('profile.changeAvatar') }}
    </v-btn>
    <input ref="fileInput" accept="image/*" class="hidden" type="file" @change="onFileChange"/>
    <AvatarCropDialog v-model="photo" @crop="upload"/>
  </div>
</template>
