<script lang="ts" setup>
definePage({
  meta: {
    hideAppChrome: true,
  },
})

import {getCurrentUser, signOut} from 'aws-amplify/auth';
import {computed, defineAsyncComponent, onMounted, ref} from 'vue';
import {useI18n} from 'vue-i18n';
import {useRoute, useRouter} from 'vue-router';
import SocialLoginButtons from '@/modules/users/components/auth/SocialLoginButtons.vue';
import {useAuth} from '@/modules/users/composables/useAuth';
import {useData} from '@/composables/useData';
import {useSignupFlow} from '@/modules/users/composables/useSignupFlow';
import {captureHandledError} from '@/plugins/sentry'

const Step1UsernameEmail = defineAsyncComponent(() => import('@/modules/users/components/signup/Step1UsernameEmail.vue'));
const Step3Verify = defineAsyncComponent(() => import('@/modules/users/components/signup/Step3Verify.vue'));
const Step4Password = defineAsyncComponent(() => import('@/modules/users/components/signup/Step4Password.vue'));
const Step5Identity = defineAsyncComponent(() => import('@/modules/users/components/signup/Step5Identity.vue'));
const Step6Avatar = defineAsyncComponent(() => import('@/modules/users/components/signup/Step6Avatar.vue'));

const {t} = useI18n();
const route = useRoute();
const router = useRouter();
const client = useData();
const {signInWithGoogle, signInWithFacebook} = useAuth();
const {
  step,
  loading,
  error,
  username,
  usernameStatus,
  usernameSuggestions,
  email,
  emailStatus,
  turnstileToken,
  verificationCode,
  password,
  confirmPassword,
  nickname,
  pronouns,
  customAvatarFile,
  defaultAvatarPreview,
  resendCooldown,
  isResendEnabled,
  canProceedCurrent,
  nextStep,
  finishSetup,
  restorePendingSignup,
  resendCode,
} = useSignupFlow();
const socialLoading = ref<'google' | 'facebook' | null>(null);
const isNonProd = !import.meta.env.PROD;
const socialError = ref('');

const stepIcons = [
  'mdi:at',
  'mdi:lock-outline',
  'mdi:shield-key-outline',
  'mdi:account-star-outline',
  'mdi:camera-account',
];
const appTitleParts = computed(() => {
  const [primary, ...rest] = t('common.appTitle').split(' ')
  return {primary, rest: rest.join(' ')}
});
const signupError = computed(() => socialError.value || error.value);

async function handleSocialSignIn(provider: 'google' | 'facebook') {
  socialLoading.value = provider;
  socialError.value = '';

  try {
    if (provider === 'google') {
      await signInWithGoogle();
      return;
    }

    await signInWithFacebook();
  } catch (err: any) {
    captureHandledError(err, { context: 'SignupView.socialOAuth' })
    socialError.value = err.message || t('auth.signup.errorGeneric');
    socialLoading.value = null;
  }
}

function onEnterKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'BUTTON') return;
  if (!canProceedCurrent.value || loading.value) return;

  if (step.value === 5) {
    void handleFinish(false);
    return;
  }

  void nextStep();
}

async function handleFinish(skipCustomAvatar = false) {
  const isComplete = await finishSetup(skipCustomAvatar);
  if (isComplete) {
    await signOut();
    await router.push('/login?welcome=1');
  }
}

function skipAvatarStep() {
  customAvatarFile.value = null;
  void nextStep();
}

onMounted(async () => {
  // Arrived from login page because account is unconfirmed
  if (route.query.unverified === '1') {
    restorePendingSignup(true);
    return;
  }

  try {
    const resumeStep = Number(route.query.resume)
    const {userId, username: cognitoUsername} = await getCurrentUser();

    if (resumeStep >= 4 && resumeStep <= 5) {
      // Resuming post-verification wizard steps (signed in, no profile yet)
      username.value = cognitoUsername
      step.value = resumeStep
      return
    }

    // Redirect away if the user already has a complete profile
    const {data} = await client.models.Profile.get({userId}, {authMode: 'userPool'});
    if (data) await router.replace('/');
  } catch (err) {
    captureHandledError(err, { context: 'SignupView.getCurrentUser' })
    // Not signed in — check sessionStorage for page-refresh mid-verification
    restorePendingSignup(false);
  }
});
</script>

<template>
  <v-container class="fill-height py-8" @keydown.enter="onEnterKey">
    <v-row align="center" style="width: 100%;">
      <!-- Signup form -->
      <v-col cols="12" lg="8">
        <div style="max-width: 720px; margin: 0 auto;">
          <div class="text-center mb-6">
            <div class="text-headline-medium font-weight-black"><span class="text-primary">{{ appTitleParts.primary }}</span>
              {{ appTitleParts.rest }}
            </div>
            <div class="text-body-large text-medium-emphasis mt-2">{{ t('auth.signup.subtitle') }}</div>
            <v-chip
                v-if="isNonProd"
                class="mt-3"
                color="warning"
                size="small"
                variant="tonal"
            >
              {{ t('auth.signup.nonProdWarning') }}
            </v-chip>
          </div>

          <SocialLoginButtons
              :google-loading="socialLoading === 'google'"
              :facebook-loading="socialLoading === 'facebook'"
              @google="handleSocialSignIn('google')"
              @facebook="handleSocialSignIn('facebook')"
          />

          <v-stepper v-model="step" class="tactile-card" elevation="0" flat>
            <v-stepper-header>
            <template v-for="n in 5" :key="n">
                <v-stepper-item
                    :color="step >= n ? 'primary' : undefined"
                    :complete="step > n"
                    :editable="false"
                    :icon="stepIcons[n - 1]"
                    :value="n"
                />
              <v-divider v-if="n < 5"/>
              </template>
            </v-stepper-header>

            <v-stepper-window>
              <v-stepper-window-item :value="1">
                <Suspense>
                  <Step1UsernameEmail
                      :email="email"
                      :email-status="emailStatus"
                      :status="usernameStatus"
                      :suggestions="usernameSuggestions"
                      :username="username"
                      @update:email="email = $event"
                      @update:turnstileToken="turnstileToken = $event"
                      @update:username="username = $event"
                  />
                </Suspense>
              </v-stepper-window-item>

              <v-stepper-window-item :value="2">
                <Suspense>
                  <Step4Password
                      :confirm-password="confirmPassword"
                      :password="password"
                      @update:password="password = $event"
                      @update:confirmPassword="confirmPassword = $event"
                  />
                </Suspense>
              </v-stepper-window-item>

              <v-stepper-window-item :value="3">
                <Suspense>
                  <Step3Verify
                      :email="email"
                      :is-resend-enabled="isResendEnabled"
                      :resend-cooldown="resendCooldown"
                      :resend-loading="loading"
                      :verification-code="verificationCode"
                      @finish="nextStep"
                      @resend="resendCode"
                      @update:verificationCode="verificationCode = $event"
                  />
                </Suspense>
              </v-stepper-window-item>

              <v-stepper-window-item :value="4">
                <Suspense>
                  <Step5Identity
                      :nickname="nickname"
                      :pronouns="pronouns"
                      @update:nickname="nickname = $event"
                      @update:pronouns="pronouns = $event"
                  />
                </Suspense>
              </v-stepper-window-item>

              <v-stepper-window-item :value="5">
                <Suspense>
                  <Step6Avatar
                      :custom-avatar-file="customAvatarFile"
                      :default-avatar-preview="defaultAvatarPreview"
                      @update:customAvatarFile="customAvatarFile = $event"
                  />
                </Suspense>
              </v-stepper-window-item>
            </v-stepper-window>

            <v-divider/>

            <v-card-actions class="pa-6 ga-3">
              <v-btn v-if="step === 2 || step === 3" class="px-6" variant="tonal" @click="step -= 1">
                {{ t('auth.signupWizard.back') }}
              </v-btn>
              <v-spacer/>
              <v-btn
                  v-if="step === 5"
                  :loading="loading"
                  class="px-10"
                  color="primary"
                  @click="handleFinish(false)"
              >
                {{ t('auth.signup.finishSetup') }}
              </v-btn>
              <v-btn
                  v-else
                  :disabled="!canProceedCurrent"
                  :loading="loading"
                  class="px-10"
                  color="primary"
                  @click="nextStep"
              >
                {{ step === 3 ? t('auth.signup.verifyAndContinue') : t('auth.signupWizard.next') }}
              </v-btn>
            </v-card-actions>
          </v-stepper>

          <div v-if="step === 5" class="text-center mt-4">
            <v-btn
                :loading="loading"
                class="text-medium-emphasis"
                size="small"
                variant="text"
                @click="skipAvatarStep"
            >
              {{ t('auth.signup.skipAvatar') }}
            </v-btn>
          </div>

          <div class="text-center mt-6 text-body-medium">
            {{ t('auth.signup.alreadyHaveAccount') }}
            <router-link class="text-primary font-weight-bold text-decoration-none ml-1" to="/login">
              {{ t('auth.signup.signInLink') }}
            </router-link>
          </div>

          <v-alert v-if="signupError" class="mt-4" rounded="xl" type="error" variant="tonal">
            {{ signupError }}
          </v-alert>
        </div>
      </v-col>

      <!-- Gale character — desktop only -->
      <v-col class="d-none d-lg-flex align-end justify-center pa-0" cols="4">
        <img :alt="t('common.galeAlt')" class="gale-character" src="/gale.png"/>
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
