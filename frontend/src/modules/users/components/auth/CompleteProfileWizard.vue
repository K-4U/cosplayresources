<script lang="ts" setup>
// @level L1-Feature
import {computed, onMounted} from 'vue'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import Step5Identity from '@/modules/users/components/signup/Step5Identity.vue'
import Step6Avatar from '@/modules/users/components/signup/Step6Avatar.vue'
import CompleteProfileUsernameStep from '@/modules/users/components/auth/CompleteProfileUsernameStep.vue'
import {useCompleteProfileFlow} from '@/modules/users/composables/useCompleteProfileFlow'
import {useI18n} from 'vue-i18n'

const {t} = useI18n()
const {
  step,
  username,
  nickname,
  pronouns,
  customAvatarFile,
  providerPictureUrl,
  defaultAvatarPreview,
  usernameStatus,
  usernameSuggestions,
  usernameError,
  nicknameError,
  pronounsError,
  initialLoading,
  isSubmitting,
  submitError,
  currentStepLabel,
  load,
  nextStep,
  previousStep,
  complete,
} = useCompleteProfileFlow()

const stepIcons = ['mdi:at', 'mdi:account-star-outline', 'mdi:camera-account']
const appTitleParts = computed(() => {
  const [primary, ...rest] = t('common.appTitle').split(' ')
  return {primary, rest: rest.join(' ')}
})

onMounted(() => {
  void load()
})
</script>

<template>
  <v-container class="fill-height py-8">
    <v-row align="center" justify="center" style="width: 100%;">
      <v-col cols="12" lg="8">
        <div style="max-width: 720px; margin: 0 auto;">
          <div class="text-center mb-6">
            <div class="text-headline-medium font-weight-black">
              <span class="text-primary">{{ appTitleParts.primary }}</span> {{ appTitleParts.rest }}
            </div>
            <div class="text-body-large text-medium-emphasis mt-2">{{ t('auth.completeProfile.subtitle') }}</div>
          </div>

          <v-card class="tactile-card" elevation="0">
            <template v-if="initialLoading">
              <v-card-text class="pa-8">
                <CenteredSpinner />
              </v-card-text>
            </template>

            <template v-else>
              <v-card-text class="pa-6 pa-md-8">
                <div aria-live="polite" class="text-body-small text-medium-emphasis mb-4">
                  {{ t('auth.completeProfile.stepAnnounce', {current: step, total: 3, label: currentStepLabel}) }}
                </div>

                <v-stepper v-model="step" class="bg-transparent" elevation="0" flat>
                  <v-stepper-header>
                    <template v-for="n in 3" :key="n">
                      <v-stepper-item
                        :color="step >= n ? 'primary' : undefined"
                        :complete="step > n"
                        :editable="false"
                        :icon="stepIcons[n - 1]"
                        :title="n === 1 ? t('auth.completeProfile.steps.username') : n === 2 ? t('auth.completeProfile.steps.identity') : t('auth.completeProfile.steps.avatar')"
                        :value="n"
                      />
                      <v-divider v-if="n < 3" />
                    </template>
                  </v-stepper-header>

                  <v-stepper-window>
                    <v-stepper-window-item :value="1">
                      <CompleteProfileUsernameStep
                        :error-messages="usernameError"
                        :status="usernameStatus"
                        :suggestions="usernameSuggestions"
                        :username="username"
                        @update:username="username = $event"
                      />
                    </v-stepper-window-item>

                    <v-stepper-window-item :value="2">
                      <Step5Identity
                        :nickname="nickname"
                        :nickname-error-messages="nicknameError"
                        :pronouns="pronouns"
                        :pronouns-error-messages="pronounsError"
                        @update:nickname="nickname = $event"
                        @update:pronouns="pronouns = $event"
                      />
                    </v-stepper-window-item>

                    <v-stepper-window-item :value="3">
                      <Step6Avatar
                        :active="step === 3"
                        autofocus
                        :custom-avatar-file="customAvatarFile"
                        :default-avatar-preview="defaultAvatarPreview"
                        :initial-avatar-preview="providerPictureUrl"
                        @update:customAvatarFile="customAvatarFile = $event"
                      />
                    </v-stepper-window-item>
                  </v-stepper-window>
                </v-stepper>
              </v-card-text>

              <v-divider />

              <v-card-actions class="pa-6 ga-3">
                <v-btn
                  v-if="step > 1"
                  class="px-6"
                  variant="tonal"
                  @click="previousStep"
                >
                  {{ t('auth.signupWizard.back') }}
                </v-btn>
                <v-spacer />
                <v-btn
                  v-if="step === 3"
                  :loading="isSubmitting"
                  class="px-10"
                  color="primary"
                  @click="complete"
                >
                  {{ t('auth.completeProfile.finish') }}
                </v-btn>
                <v-btn
                  v-else
                  :loading="isSubmitting"
                  class="px-10"
                  color="primary"
                  @click="nextStep"
                >
                  {{ t('auth.signupWizard.next') }}
                </v-btn>
              </v-card-actions>
            </template>
          </v-card>

          <v-alert v-if="submitError" class="mt-4" rounded="xl" type="error" variant="tonal">
            {{ submitError }}
          </v-alert>
        </div>
      </v-col>

      <v-col class="d-none d-lg-flex align-end justify-center pa-0" cols="4">
        <img :alt="t('common.galeAlt')" class="gale-character" src="/gale.png">
      </v-col>
    </v-row>
  </v-container>
</template>

<style scoped>
.gale-character {
  width: 100%;
  max-height: 70vh;
  object-fit: contain;
  object-position: bottom center;
}
</style>
