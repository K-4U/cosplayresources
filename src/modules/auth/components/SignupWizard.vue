<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import {fetchAuthSession, getCurrentUser, updateUserAttributes} from 'aws-amplify/auth'
import {uploadData} from 'aws-amplify/storage'
import {useI18n} from 'vue-i18n'
import {useToastStore} from '../../../stores/toast'
import {useAuth} from '../composables/useAuth'
import {useData} from '../../../composables/useData'

const {t, tm} = useI18n()
const toast = useToastStore()
const {isAdmin} = useAuth()
const client = useData({authMode: 'userPool'})
const step = ref(1)
const name = ref('')
const pronouns = ref('')
const loading = ref(false)
const error = ref('')
const avatarPreview = ref('')
const pronounOptions = computed(() => tm('profile.pronounOptions') as string[])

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
    error.value = t('auth.signupWizard.validationRequired')
    return
  }

  loading.value = true
  error.value = ''

  try {
    const {userId} = await toast.debug(isAdmin.value, getCurrentUser(), {
      loading: 'Debug: Fetching current user...',
      success: 'Debug: User found',
      error: 'Debug: Failed to get user'
    })

    const {identityId} = await toast.debug(isAdmin.value, fetchAuthSession(), {
      loading: 'Debug: Fetching auth session...',
      success: 'Debug: Session fetched',
      error: 'Debug: Failed to fetch session'
    })

    const avatarUrl = getAvatarUrl(pronouns.value)
    const response = await toast.debug(isAdmin.value, fetch(avatarUrl), {
      loading: 'Debug: Fetching avatar SVG...',
      success: 'Debug: Avatar SVG fetched',
      error: 'Debug: Failed to fetch avatar SVG'
    })
    const svgContent = await toast.debug(isAdmin.value, response.text(), {
      loading: 'Debug: Reading SVG content...',
      success: 'Debug: SVG content read',
      error: 'Debug: Failed to read SVG content'
    })

    const fileName = 'default-avatar.svg'
    const path = `profile-pics/${identityId}/${fileName}`

    await toast.debug(isAdmin.value, uploadData({
      path,
      data: svgContent,
      options: {
        contentType: 'image/svg+xml'
      }
    }).result, {
      loading: 'Debug: Uploading avatar to S3...',
      success: 'Debug: Avatar uploaded',
      error: 'Debug: Upload failed'
    })

    await toast.debug(isAdmin.value, updateUserAttributes({
      userAttributes: {
        nickname: name.value,
        'custom:pronouns': pronouns.value,
        'custom:lastSeen': new Date().toISOString()
      }
    }), {
      loading: 'Debug: Updating Cognito attributes...',
      success: 'Debug: Cognito updated',
      error: 'Debug: Cognito update failed'
    })

    await toast.debug(isAdmin.value, client.models.Profile.create({
      userId,
      name: name.value,
      pronouns: pronouns.value,
      profilePic: path,
      lastLogin: new Date().toISOString()
    }), {
      loading: 'Debug: Creating Profile record...',
      success: 'Debug: Profile created',
      error: 'Debug: Profile creation failed'
    })

    toast.success(`Profile created! ${t('common.welcome')} to ${t('common.appTitle')}.`)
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
        <span class="text-body-2">{{ t('auth.signupWizard.subtitle') }}</span>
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
            <p class="text-caption text-medium-emphasis mb-4 uppercase tracking-widest font-weight-bold">
              {{ t('auth.signupWizard.avatarPreview') }}</p>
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
