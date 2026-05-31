<script lang="ts" setup>
import {getCurrentUser, signOut} from 'aws-amplify/auth';
import {defineAsyncComponent, onMounted} from 'vue';
import {useI18n} from 'vue-i18n';
import {useRoute, useRouter} from 'vue-router';
import {useData} from '../composables/useData';
import {useSignupFlow} from '../modules/auth/composables/useSignupFlow';

const Step1Username = defineAsyncComponent(() => import('../modules/auth/components/signup/Step1Username.vue'));
const Step2Email = defineAsyncComponent(() => import('../modules/auth/components/signup/Step2Email.vue'));
const Step3Verify = defineAsyncComponent(() => import('../modules/auth/components/signup/Step3Verify.vue'));
const Step4Password = defineAsyncComponent(() => import('../modules/auth/components/signup/Step4Password.vue'));
const Step5Identity = defineAsyncComponent(() => import('../modules/auth/components/signup/Step5Identity.vue'));
const Step6Avatar = defineAsyncComponent(() => import('../modules/auth/components/signup/Step6Avatar.vue'));
const Step7Language = defineAsyncComponent(() => import('../modules/auth/components/signup/Step7Language.vue'));

const {t} = useI18n();
const route = useRoute();
const router = useRouter();
const client = useData();
const {
  step,
  loading,
  error,
  username,
  usernameStatus,
  email,
  turnstileToken,
  verificationCode,
  password,
  confirmPassword,
  nickname,
  pronouns,
  language,
  customAvatarFile,
  defaultAvatarPreview,
  canProceedCurrent,
  nextStep,
  finishSetup,
} = useSignupFlow();

const stepIcons = [
  'mdi:at',
  'mdi:email-outline',
  'mdi:shield-key-outline',
  'mdi:lock-outline',
  'mdi:translate',
  'mdi:account-star-outline',
  'mdi:camera-account',
];

function onEnterKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'BUTTON') return;
  if (!canProceedCurrent.value || loading.value) return;

  if (step.value === 7) {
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
  try {
    const resumeStep = Number(route.query.resume)
    const {userId, username: cognitoUsername} = await getCurrentUser();

    if (resumeStep >= 4 && resumeStep <= 7) {
      // Resuming a partially-completed signup — pre-fill username and jump to the right step
      username.value = cognitoUsername
      step.value = resumeStep
      return
    }

    // Not resuming: redirect away if the user already has a complete profile
    const {data} = await client.models.Profile.get({userId}, {authMode: 'userPool'});
    if (data) await router.replace('/');
  } catch {
    // Not signed in — show signup form from step 1
  }
});
</script>

<template>
  <v-container class="fill-height d-flex align-center justify-center py-8" @keydown.enter="onEnterKey">
    <div style="width: 100%; max-width: 720px;">
      <div class="text-center mb-6">
        <div class="text-h4 font-weight-black"><span class="text-primary">Cosplay</span> Resources</div>
        <div class="text-body-1 text-medium-emphasis mt-2">{{ t('auth.signup.subtitle') }}</div>
      </div>

      <v-stepper v-model="step" class="glass-card" elevation="0" flat>
        <v-stepper-header>
          <template v-for="n in 7" :key="n">
            <v-stepper-item
                :color="step >= n ? 'primary' : undefined"
                :complete="step > n"
                :editable="false"
                :icon="stepIcons[n - 1]"
                :value="n"
            />
            <v-divider v-if="n < 7"/>
          </template>
        </v-stepper-header>

        <v-stepper-window>
          <v-stepper-window-item :value="1">
            <Suspense>
              <Step1Username :status="usernameStatus" :username="username" @update:username="username = $event"/>
            </Suspense>
          </v-stepper-window-item>

          <v-stepper-window-item :value="2">
            <Suspense>
              <Step2Email
                  :email="email"
                  :turnstile-token="turnstileToken"
                  @update:email="email = $event"
                  @update:turnstileToken="turnstileToken = $event"
              />
            </Suspense>
          </v-stepper-window-item>

          <v-stepper-window-item :value="3">
            <Suspense>
              <Step3Verify
                  :email="email"
                  :verification-code="verificationCode"
                  @finish="nextStep"
                  @update:verificationCode="verificationCode = $event"
              />
            </Suspense>
          </v-stepper-window-item>

          <v-stepper-window-item :value="4">
            <Suspense>
              <Step4Password
                  :confirm-password="confirmPassword"
                  :password="password"
                  @update:password="password = $event"
                  @update:confirmPassword="confirmPassword = $event"
              />
            </Suspense>
          </v-stepper-window-item>

          <v-stepper-window-item :value="5">
            <Suspense>
              <Step7Language
                  :language="language"
                  @update:language="language = $event"
              />
            </Suspense>
          </v-stepper-window-item>

          <v-stepper-window-item :value="6">
            <Suspense>
              <Step5Identity
                  :nickname="nickname"
                  :pronouns="pronouns"
                  @update:nickname="nickname = $event"
                  @update:pronouns="pronouns = $event"
              />
            </Suspense>
          </v-stepper-window-item>

          <v-stepper-window-item :value="7">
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
          <v-btn v-if="step === 2" class="text-none px-6" rounded="xl" variant="tonal" @click="step -= 1">
            {{ t('auth.signupWizard.back') }}
          </v-btn>
          <v-spacer/>
          <v-btn
              v-if="step === 7"
              :loading="loading"
              class="text-none font-weight-bold px-10"
              color="primary"
              rounded="xl"
              size="large"
              variant="flat"
              @click="handleFinish(false)"
          >
            {{ t('auth.signup.finishSetup') }}
          </v-btn>
          <v-btn
              v-else
              :disabled="!canProceedCurrent"
              :loading="loading"
              class="text-none font-weight-bold px-10"
              color="primary"
              rounded="xl"
              size="large"
              variant="flat"
              @click="nextStep"
          >
            {{ step === 3 ? t('auth.signup.verifyAndContinue') : t('auth.signupWizard.next') }}
          </v-btn>
        </v-card-actions>
      </v-stepper>

      <div v-if="step === 7" class="text-center mt-4">
        <v-btn
            :loading="loading"
            class="text-none text-medium-emphasis"
            size="small"
            variant="text"
            @click="skipAvatarStep"
        >
          {{ t('auth.signup.skipAvatar') }}
        </v-btn>
      </div>

      <div class="text-center mt-6 text-body-2">
        {{ t('auth.signup.alreadyHaveAccount') }}
        <router-link class="text-primary font-weight-bold text-decoration-none ml-1" to="/login">
          {{ t('auth.signup.signInLink') }}
        </router-link>
      </div>

      <v-alert v-if="error" class="mt-4" rounded="xl" type="error" variant="tonal">
        {{ error }}
      </v-alert>
    </div>
  </v-container>
</template>
