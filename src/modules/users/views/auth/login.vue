<script setup lang="ts">
definePage({
  meta: {
    titleKey: 'pageTitles.login',
    redirectIfAuthenticated: true,
    hideAppChrome: true,
  },
})

import {BETA} from '@amplify/modules/generic/shared/config';
import {computed, onBeforeUnmount, onMounted, ref} from 'vue';
import {Hub} from 'aws-amplify/utils';
import {useI18n} from 'vue-i18n';
import {useRoute, useRouter} from 'vue-router';
import SocialLoginButtons from '@/modules/users/components/auth/SocialLoginButtons.vue';
import WashiTape from '@/components/ui/WashiTape.vue';
import {useAuth} from '@/modules/users/composables/useAuth';
import {useLogin} from '@/modules/users/composables/useLogin';
import {rememberLoginReturn} from '@/modules/users/utils/returnTarget';
import {captureHandledError} from '@/plugins/sentry'
import {TOTP_LENGTH} from '@/modules/users/utils/totp'

const {t} = useI18n();
const router = useRouter();
const route = useRoute();
const {identifier, password, errors, loading, error, submitLogin, totpStep, totpCode, submitTotp, cancelTotp} = useLogin();
const {signInWithProvider} = useAuth();

const showPassword = ref(false);
const identifierField = ref<{ focus?: () => void } | null>(null);
const socialLoading = ref<string | null>(null);
let lastSocialProvider: string | null = null;
const socialError = ref('');
const socialRedirectFailed = ref(false);
const isWelcome = route.query.welcome === '1';
const isReset = route.query.reset === '1';
const isNonProd = !import.meta.env.PROD;
const appTitleParts = computed(() => {
  const [primary, ...rest] = t('common.appTitle').split(' ')
  return {primary, rest: rest.join(' ')}
});
const loginError = computed(() => socialError.value || error.value);

let hubListener: (() => void) | null = null;

function resolvePostLoginRoute() {
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '';
  if (redirect.startsWith('/') && !redirect.startsWith('//')) {
    return redirect;
  }
  return '/';
}

async function handleSubmitLogin() {
  socialError.value = '';
  socialRedirectFailed.value = false;
  await submitLogin();
}

async function handleSocialSignIn(providerKey: string) {
  socialLoading.value = providerKey;
  lastSocialProvider = providerKey;
  socialError.value = '';
  socialRedirectFailed.value = false;
  // The Hosted UI round trip reloads the app: the router guard sends the browser back from this.
  rememberLoginReturn(route.query.redirect);

  try {
    await signInWithProvider(providerKey);
  } catch (err: any) {
    captureHandledError(err, { context: 'LoginView.socialOAuth' })
    socialError.value = err.message || t('auth.login.errorGeneric');
    socialLoading.value = null;
  }
}

onMounted(() => {
  hubListener = Hub.listen('auth', ({payload}) => {
    if (payload.event === 'signedIn') {
      router.push(resolvePostLoginRoute());
      return;
    }

    if (payload.event === 'signInWithRedirect_failure') {
      socialLoading.value = null;
      socialRedirectFailed.value = true;
      socialError.value = t('auth.login.socialRedirectError');
    }
  });
  identifierField.value?.focus?.();
});

onBeforeUnmount(() => {
  if (hubListener) hubListener();
});
</script>

<template>
  <v-container class="h-full flex items-center justify-center py-8">
    <div style="width: 100%; max-width: 480px;">

      <v-btn class="mb-4" prepend-icon="mdi:arrow-left" to="/" variant="text">{{ t('auth.login.backHome') }}</v-btn>

      <!-- Branding -->
      <div class="text-center mb-6">
        <div class="text-[28px] leading-9 font-heading font-black">
          <span class="text-primary">{{ appTitleParts.primary }}</span> {{ appTitleParts.rest }}
        </div>
        <div class="text-base mt-2" :class="isWelcome ? 'text-success font-medium' : 'text-medium-emphasis'">
          {{ isWelcome ? t('auth.login.welcome.subtitle') : t('auth.login.subtitle') }}
        </div>
        <v-chip
            v-if="isNonProd"
            class="mt-3"
            color="warning"
            size="small"
            variant="tonal"
        >
          {{ t('auth.login.nonProdWarning') }}
        </v-chip>
      </div>

      <div class="relative">
        <WashiTape seed="sign-in"/>
        <v-card>
          <v-card-text class="p-6">

            <!-- Welcome banner after signup -->
            <v-alert
                v-if="isWelcome"
                class="mb-5"
                icon="mdi:party-popper"
                rounded="xl"
                type="success"
                variant="tonal"
            >
              {{ t('auth.login.welcome.alert') }}
            </v-alert>

            <v-alert
                v-if="isReset"
                class="mb-5"
                icon="mdi:check-circle-outline"
                rounded="xl"
                type="success"
                variant="tonal"
            >
              {{ t('auth.login.resetSuccessAlert') }}
            </v-alert>

            <!-- Second step: the code from the authenticator app -->
            <v-form v-if="totpStep" @submit.prevent="submitTotp">
              <h2 class="text-xl font-heading font-bold mb-1">{{ t('auth.login.totp.title') }}</h2>
              <p class="text-sm text-medium-emphasis mb-4">{{ t('auth.login.totp.hint') }}</p>
              <!-- `finish` fires on the last digit, so a pasted or autofilled code signs in at once. -->
              <v-otp-input
                  v-model="totpCode"
                  :aria-label="t('auth.login.totp.label')"
                  :disabled="loading"
                  :error="!!error"
                  :length="TOTP_LENGTH"
                  autofocus
                  class="mb-4"
                  type="number"
                  variant="outlined"
                  @finish="submitTotp"
              />
              <v-btn :loading="loading" block color="primary" prepend-icon="mdi:login" type="submit">
                {{ t('auth.login.totp.submit') }}
              </v-btn>
              <v-btn block class="mt-2" prepend-icon="mdi:arrow-left" variant="text" @click="cancelTotp">
                {{ t('auth.login.totp.back') }}
              </v-btn>
            </v-form>

            <SocialLoginButtons
                v-if="!totpStep"
                :loading-provider="socialLoading"
                @select="handleSocialSignIn"
            />

            <!-- Login form -->
            <v-form v-if="!totpStep" @submit.prevent="handleSubmitLogin">
              <v-text-field
                  ref="identifierField"
                  v-model="identifier"
                  :error-messages="errors.identifier"
                  :label="t('auth.login.usernameOrEmail')"
                  autocomplete="username"
                  class="mb-2"
                  prepend-inner-icon="mdi:account-outline"
                  rounded="xl"
                  variant="outlined"
              />

              <v-text-field
                  v-model="password"
                  :append-inner-icon="showPassword ? 'mdi:eye-off-outline' : 'mdi:eye-outline'"
                  :error-messages="errors.password"
                  :label="t('auth.login.password')"
                  :type="showPassword ? 'text' : 'password'"
                  autocomplete="current-password"
                  class="mb-2"
                  prepend-inner-icon="mdi:lock-outline"
                  rounded="xl"
                  variant="outlined"
                  @click:append-inner="showPassword = !showPassword"
              />

              <div class="flex justify-end mb-5">
                <router-link
                    class="text-primary font-bold no-underline text-sm"
                    to="/forgot-password"
                >
                  {{ t('auth.login.forgotPasswordLink') }}
                </router-link>
              </div>

              <v-btn prepend-icon="mdi:login"
                  :loading="loading"
                  block

                  color="primary"
                  type="submit"
              >
                {{ t('auth.login.sign.in') }}
              </v-btn>
            </v-form>

            <v-alert
                v-if="loginError"
                aria-live="assertive"
                class="mt-5"
                rounded="xl"
                type="error"
                variant="tonal"
            >
              <div class="flex flex-wrap items-center gap-2">
                <span>{{ loginError }}</span>
                <v-btn prepend-icon="mdi:refresh"
                    v-if="socialRedirectFailed"
                    color="error"
                    size="small"
                    @click="lastSocialProvider && handleSocialSignIn(lastSocialProvider)"
                >
                  {{ t('auth.login.retrySocialSignIn') }}
                </v-btn>
              </div>
            </v-alert>
          </v-card-text>
        </v-card>
      </div>

      <div class="text-center mt-6 text-sm">
        <div class="mb-2">{{ BETA ? t('auth.invite.betaNote') : t('auth.login.noAccount') }}</div>
        <v-btn block to="/signup">
          {{ BETA ? t('auth.invite.have') : t('auth.login.sign.upLink') }}
        </v-btn>
      </div>
    </div>
  </v-container>
</template>
