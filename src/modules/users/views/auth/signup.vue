<script lang="ts" setup>
definePage({
  meta: {
    titleKey: 'pageTitles.signup',
    hideAppChrome: true,
  },
})

import {getCurrentUser, signOut} from 'aws-amplify/auth';
import {computed, defineAsyncComponent, onMounted, ref} from 'vue';
import {BETA} from '@amplify/modules/generic/shared/config';
import CenteredSpinner from '@/components/CenteredSpinner.vue';
import InviteGate from '@/modules/users/components/auth/InviteGate.vue';
import {useInvite} from '@/modules/users/composables/useInvite';
import {useI18n} from 'vue-i18n';
import {useRoute, useRouter} from 'vue-router';
import SocialLoginButtons from '@/modules/users/components/auth/SocialLoginButtons.vue';
import WashiTape from '@/components/ui/WashiTape.vue';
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
const {signInWithProvider} = useAuth();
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
  ageConfirmed,
  verificationCode,
  password,
  confirmPassword,
  nickname,
  pronouns,
  groups,
  customAvatarFile,
  defaultAvatarPreview,
  errors,
  resendCooldown,
  isResendEnabled,
  canProceedCurrent,
  nextStep,
  finishSetup,
  restorePendingSignup,
  resendCode,
} = useSignupFlow();
const {acceptedInvite, submitInvite} = useInvite();
// Closed beta: until we know whether a sign-up is being resumed (or the invite link holds), show neither the question nor the form.
const settling = ref(BETA);
const inviteFromLink = String(route.query.invite ?? '');
const needsInvite = computed(() => BETA && step.value === 1 && !acceptedInvite.value);
const socialLoading = ref<string | null>(null);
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

async function handleSocialSignIn(providerKey: string) {
  socialLoading.value = providerKey;
  socialError.value = '';

  try {
    await signInWithProvider(providerKey);
  } catch (err: any) {
    captureHandledError(err, { context: 'SignupView.socialOAuth' })
    socialError.value = err.message || t('auth.signup.errorGeneric');
    socialLoading.value = null;
  }
}

function onEnterKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'BUTTON') return;
  if (needsInvite.value) return;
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

// The last step: there is no "next" after the avatar, skipping finishes the signup with the default avatar.
function skipAvatarStep() {
  customAvatarFile.value = null;
  void handleFinish(true);
}

/** `/signup?invite=K7MP-4XQR`: accepted without typing. The code leaves the address bar, so it is not shared by accident. */
async function takeInviteFromLink() {
  if (!BETA || !inviteFromLink) return;
  const {invite: _invite, ...query} = route.query;
  void router.replace({query});
  await submitInvite(inviteFromLink);
}

onMounted(async () => {
  await resumeOrStart();
  if (step.value === 1) await takeInviteFromLink();
  settling.value = false;
});

async function resumeOrStart() {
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
    const {data} = await client.models.Profile.get({userId});
    if (data) await router.replace('/');
  } catch (err) {
    captureHandledError(err, { context: 'SignupView.getCurrentUser' })
    // Not signed in — check sessionStorage for page-refresh mid-verification
    restorePendingSignup(false);
  }
}
</script>

<template>
  <v-container class="h-full py-8" @keydown.enter="onEnterKey">
    <v-row align="center" justify="center">
      <v-col class="hidden lg:block" cols="2" aria-hidden="true"/>
      <!-- Signup form -->
      <v-col class="min-w-0" cols="12" lg="8">
        <div class="mx-auto max-w-[720px]">
          <v-btn class="mb-4" prepend-icon="mdi:arrow-left" to="/" variant="text">{{ t('auth.login.backHome') }}</v-btn>
          <div class="text-center mb-6">
            <div class="text-[28px] leading-9 font-heading font-black"><span class="text-primary">{{ appTitleParts.primary }}</span>
              {{ appTitleParts.rest }}
            </div>
            <div class="text-base text-medium-emphasis mt-2">{{ t('auth.signup.subtitle') }}</div>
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

          <CenteredSpinner v-if="settling"/>

          <InviteGate v-else-if="needsInvite" :initial-code="inviteFromLink"/>

          <template v-else>
          <p v-if="BETA && step === 1" class="mt-0 mb-4 flex items-center justify-center gap-2 text-sm text-medium-emphasis" role="status">
            <v-icon color="success" icon="mdi:check-circle" size="small"/>
            {{ t('auth.invite.accepted') }}
          </p>

          <SocialLoginButtons
              v-if="step === 1"
              :loading-provider="socialLoading"
              @select="handleSocialSignIn"
          />

          <div class="relative">
            <WashiTape seed="signup-wizard"/>
            <v-card>
              <v-stepper v-model="step" class="bg-transparent overflow-clip" elevation="0" flat>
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

                <v-stepper-window class="mx-4 sm:mx-6 overflow-clip">
                  <v-stepper-window-item :value="1">
                    <Suspense>
                      <Step1UsernameEmail
                          v-model:email="email"
                          v-model:age-confirmed="ageConfirmed"
                          v-model:turnstile-token="turnstileToken"
                          v-model:username="username"
                          :email-error-messages="errors.email"
                          :email-status="emailStatus"
                          :status="usernameStatus"
                          :suggestions="usernameSuggestions"
                          :username-error-messages="errors.username"
                      />
                    </Suspense>
                  </v-stepper-window-item>

                  <v-stepper-window-item :value="2">
                    <Suspense>
                      <Step4Password
                          v-model:confirm-password="confirmPassword"
                          v-model:password="password"
                          :confirm-password-error-messages="errors.confirmPassword"
                          :password-error-messages="errors.password"
                      />
                    </Suspense>
                  </v-stepper-window-item>

                  <v-stepper-window-item :value="3">
                    <Suspense>
                      <Step3Verify
                          v-model:verification-code="verificationCode"
                          :email="email"
                          :error-message="errors.verificationCode"
                          :is-resend-enabled="isResendEnabled"
                          :resend-cooldown="resendCooldown"
                          :resend-loading="loading"
                          @finish="nextStep"
                          @resend="resendCode"
                      />
                    </Suspense>
                  </v-stepper-window-item>

                  <v-stepper-window-item :value="4">
                    <Suspense>
                      <Step5Identity
                          v-model:nickname="nickname"
                          v-model:pronouns="pronouns"
                          v-model:groups="groups"
                          :nickname-error-messages="errors.nickname"
                          :pronouns-error-messages="errors.pronouns"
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

                <v-card-actions class="p-6 gap-3">
                  <v-btn prepend-icon="mdi:arrow-left" v-if="step === 2 || step === 3" @click="step -= 1">
                    {{ t('auth.signupWizard.back') }}
                  </v-btn>
                  <v-spacer/>
                  <v-btn prepend-icon="mdi:check"
                      v-if="step === 5"
                      :loading="loading"
                 
                      color="primary"
                      @click="handleFinish(false)"
                  >
                    {{ t('auth.signup.finishSetup') }}
                  </v-btn>
                  <v-btn append-icon="mdi:arrow-right"
                      v-else
                      :disabled="!canProceedCurrent"
                      :loading="loading"
                 
                      color="primary"
                      @click="nextStep"
                  >
                    {{ step === 3 ? t('auth.signup.verifyAndContinue') : t('auth.signupWizard.next') }}
                  </v-btn>
                </v-card-actions>
              </v-stepper>
            </v-card>
          </div>

          <div v-if="step === 5" class="text-center mt-4">
            <v-btn append-icon="mdi:skip-next-outline"
                :loading="loading"
               
                size="small"
                @click="skipAvatarStep"
            >
              {{ t('auth.signup.skipAvatar') }}
            </v-btn>
          </div>
          </template>

          <div class="text-center mt-6 text-sm">
            {{ t('auth.signup.alreadyHaveAccount') }}
            <router-link class="text-primary font-bold no-underline ml-1" to="/login">
              {{ t('auth.signup.signInLink') }}
            </router-link>
          </div>

          <v-alert v-if="signupError" class="mt-4" rounded="xl" type="error" variant="tonal">
            {{ signupError }}
          </v-alert>
        </div>
      </v-col>

      <!-- Gale character — desktop only -->
      <v-col class="hidden lg:flex items-end justify-center p-0" cols="2">
        <img :alt="t('common.galeAlt')" class="w-full max-h-[70vh] object-contain object-bottom" src="/gale.png"/>
      </v-col>
    </v-row>
  </v-container>
</template>
