<script setup lang="ts">
import { ref, watch } from 'vue'
import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../../../amplify/data/resource'
import { getCurrentUser, fetchAuthSession, updateUserAttributes } from 'aws-amplify/auth'
import { uploadData } from 'aws-amplify/storage'
import { useI18n } from 'vue-i18n'
import { useToastStore } from '../../../stores/toast'

const { t } = useI18n()
const toast = useToastStore()
const client = generateClient<Schema>({ authMode: 'userPool' })
const step = ref(1)
const name = ref('')
const pronouns = ref('')
const loading = ref(false)
const error = ref('')
const avatarPreview = ref('')

const pronounOptions = [
  'he/him',
  'she/her',
  'they/them',
  'other'
]

const getAvatarUrl = (p: string) => {
  if (p === 'he/him') return '/avatars/he-him.svg'
  if (p === 'she/her') return '/avatars/she-her.svg'
  if (p === 'they/them') return '/avatars/they-them.svg'
  return '/avatars/other.svg'
}

watch(pronouns, (val) => {
  if (val) {
    avatarPreview.value = getAvatarUrl(val)
  }
})

async function finishWizard() {
  if (!name.value || !pronouns.value) {
    error.value = 'Please fill in all fields'
    return
  }

  loading.value = true
  error.value = ''

  try {
    const { userId } = await getCurrentUser()
    const { identityId } = await fetchAuthSession()
    
    // Fetch the pre-built SVG content to copy it to the user's S3 folder
    const avatarUrl = getAvatarUrl(pronouns.value)
    const response = await fetch(avatarUrl)
    const svgContent = await response.text()
    
    const fileName = `default-avatar.svg`
    // Use identityId for S3 path to match {entity_id} policy in storage resource
    const path = `profile-pics/${identityId}/${fileName}`
    
    await uploadData({
      path,
      data: svgContent,
      options: {
        contentType: 'image/svg+xml'
      }
    }).result

    await updateUserAttributes({
      userAttributes: {
        nickname: name.value,
        'custom:pronouns': pronouns.value,
        'custom:lastSeen': new Date().toISOString()
      }
    })

    await client.models.Profile.create({
      userId,
      name: name.value,
      pronouns: pronouns.value,
      profilePic: path,
      lastLogin: new Date().toISOString()
    })

    toast.success('Profile created! Welcome to Cosplay Resources.')
    emit('finished')
  } catch (err: any) {
    console.error('Wizard error:', err)
    error.value = err.message || 'An error occurred'
    toast.error(error.value)
  } finally {
    loading.value = false
  }
}

const emit = defineEmits(['finished'])
</script>

<template>
  <v-card class="glass-card mx-auto" max-width="500" elevation="0">
    <v-card-title class="text-h5 font-weight-black pa-6 pb-0">
      {{ t('auth.signupWizard.title') }}
    </v-card-title>
    
    <v-card-text class="pa-8 pt-2">
      <p class="text-h6 text-medium-emphasis mb-8" style="line-height: 1.6;">
        {{ t('auth.signupWizard.celebration') }} <br/>
        <span class="text-body-2">We're thrilled to have you join our community. Let's get you set up.</span>
      </p>

      <v-window v-model="step">
        <v-window-item :value="1">
          <v-text-field
            v-model="name"
            :label="t('auth.signupWizard.nameLabel')"
            variant="outlined"
            prepend-inner-icon="mdi-account-edit-outline"
            required
            color="primary"
            rounded="xl"
            class="mt-2"
          ></v-text-field>
        </v-window-item>

        <v-window-item :value="2">
          <v-select
            v-model="pronouns"
            :items="pronounOptions"
            :label="t('auth.signupWizard.pronounsLabel')"
            variant="outlined"
            prepend-inner-icon="mdi-account-heart-outline"
            required
            color="primary"
            rounded="xl"
            class="mt-2"
          ></v-select>
          
          <div v-if="pronouns" class="text-center mt-6">
            <p class="text-caption text-medium-emphasis mb-4 uppercase tracking-widest font-weight-bold">Avatar Preview</p>
            <div class="d-inline-block glass-card border-opacity-50 overflow-hidden pa-1" style="border-radius: 20px;">
              <v-img :src="avatarPreview" width="120" height="120" style="border-radius: 16px; overflow: hidden;"></v-img>
            </div>
          </div>
        </v-window-item>
      </v-window>
    </v-card-text>

    <v-card-actions class="pa-8 pt-0">
      <v-btn
        v-if="step > 1"
        variant="tonal"
        @click="step--"
        class="text-none px-6"
        rounded="xl"
      >
        {{ t('auth.signupWizard.back') }}
      </v-btn>
      <v-spacer></v-spacer>
      <v-btn
        v-if="step < 2"
        color="primary"
        variant="flat"
        @click="step++"
        :disabled="!name"
        class="text-none font-weight-bold px-10"
        rounded="xl"
        size="large"
      >
        {{ t('auth.signupWizard.next') }}
      </v-btn>
      <v-btn
        v-else
        color="primary"
        variant="flat"
        @click="finishWizard"
        :loading="loading"
        :disabled="!pronouns"
        class="text-none font-weight-bold px-10"
        rounded="xl"
        size="large"
      >
        {{ t('auth.signupWizard.complete') }}
      </v-btn>
    </v-card-actions>

    <v-alert
      v-if="error"
      type="error"
      variant="tonal"
      closable
      class="ma-4"
    >
      {{ error }}
    </v-alert>
  </v-card>
</template>
