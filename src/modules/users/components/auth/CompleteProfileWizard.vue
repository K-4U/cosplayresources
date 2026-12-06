<script lang="ts" setup>
// @level L1-Feature
import {computed, onMounted} from 'vue'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import WashiTape from '@/components/ui/WashiTape.vue'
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
  groups,
  customAvatarFile,
  providerPictureUrl,
  defaultAvatarPreview,
  usernameStatus,
  usernameSuggestions,
  usernameError,
  ageConfirmed,
  agreementError,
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
  <v-container class="h-full py-8">
    <v-row align="center" justify="center" style="width: 100%;">
      <v-col cols="12" lg="8">
        <div style="max-width: 720px; margin: 0 auto;">
          <div class="text-center mb-6">
            <div class="text-[28px] leading-9 font-heading font-black">
              <span class="text-primary">{{ appTitleParts.primary }}</span> {{ appTitleParts.rest }}
            </div>
            <div class="text-base text-medium-emphasis mt-2">{{ t('auth.completeProfile.subtitle') }}</div>
          </div>

          <div class="relative">
            <WashiTape seed="complete-profile-wizard"/>
            <v-card>
              <template v-if="initialLoading">
                <v-card-text class="p-8">
                  <CenteredSpinner />
                </v-card-text>
              </template>

              <template v-else>
                <v-card-text class="p-6 md:p-8">
                  <div aria-live="polite" class="text-xs text-medium-emphasis mb-4">
                    {{ t('auth.completeProfile.stepAnnounce', {current: step, total: 3, label: currentStepLabel}) }}
                  </div>

                  <v-stepper v-model="step" class="bg-transparent overflow-clip" elevation="0" flat>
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

                    <v-stepper-window class="overflow-clip">
                      <v-stepper-window-item :value="1">
                        <CompleteProfileUsernameStep
                          v-model:age-confirmed="ageConfirmed"
                          v-model:username="username"
                          :agreement-error="agreementError"
                          :error-messages="usernameError"
                          :status="usernameStatus"
                          :suggestions="usernameSuggestions"
                        />
                      </v-stepper-window-item>

                      <v-stepper-window-item :value="2">
                        <Step5Identity
                          v-model:nickname="nickname"
                          v-model:pronouns="pronouns"
                          v-model:groups="groups"
                          :nickname-error-messages="nicknameError"
                          :pronouns-error-messages="pronounsError"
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

                <v-card-actions class="p-6 gap-3">
                  <v-btn prepend-icon="mdi:arrow-left"
                    v-if="step > 1"
                    class="px-6"
                    variant="tonal"
                    @click="previousStep"
                  >
                    {{ t('auth.signupWizard.back') }}
                  </v-btn>
                  <v-spacer />
                  <v-btn prepend-icon="mdi:check"
                    v-if="step === 3"
                    :loading="isSubmitting"
                 
                    color="primary"
                    @click="complete"
                  >
                    {{ t('auth.completeProfile.finish') }}
                  </v-btn>
                  <v-btn append-icon="mdi:arrow-right"
                    v-else
                    :loading="isSubmitting"
                 
                    color="primary"
                    @click="nextStep"
                  >
                    {{ t('auth.signupWizard.next') }}
                  </v-btn>
                </v-card-actions>
              </template>
            </v-card>
          </div>

          <v-alert v-if="submitError" class="mt-4" rounded="xl" type="error" variant="tonal">
            {{ submitError }}
          </v-alert>
        </div>
      </v-col>

      <v-col class="hidden lg:flex items-end justify-center p-0" cols="4">
        <img :alt="t('common.galeAlt')" class="w-full max-h-[70vh] object-contain object-bottom" src="/gale.png">
      </v-col>
    </v-row>
  </v-container>
</template>
