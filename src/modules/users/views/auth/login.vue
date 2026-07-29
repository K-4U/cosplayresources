<script setup lang="ts">
definePage({
  meta: {
    redirectIfAuthenticated: true,
    hideAppChrome: true,
  },
})

import {computed, onBeforeUnmount, onMounted, ref} from 'vue';
import {Hub} from 'aws-amplify/utils';
import {useI18n} from 'vue-i18n';
import {useRoute, useRouter} from 'vue-router';
import SocialLoginButtons from '@/modules/users/components/auth/SocialLoginButtons.vue';
import {useAuth} from '@/modules/users/composables/useAuth';
import {useLogin} from '@/modules/users/composables/useLogin';

const {t} = useI18n();
const router = useRouter();
const route = useRoute();
const {identifier, password, loading, error, submitLogin} = useLogin();
const {signInWithGoogle, signInWithFacebook} = useAuth();

const showPassword = ref(false);
const identifierField = ref<{ focus?: () => void } | null>(null);
const socialLoading = ref<'google' | 'facebook' | null>(null);
const socialError = ref('');
const isWelcome = route.query.welcome === '1';
const isReset = route.query.reset === '1';
const appTitleParts = computed(() => {
  const [primary, ...rest] = t('common.appTitle').split(' ')
  return {primary, rest: rest.join(' ')}
});
const loginError = computed(() => socialError.value || error.value);

let hubListener: (() => void) | null = null;

async function handleSubmitLogin() {
  socialError.value = '';
  await submitLogin();
}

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
    socialError.value = err.message || t('auth.login.errorGeneric');
    socialLoading.value = null;
  }
}

onMounted(() => {
  hubListener = Hub.listen('auth', ({payload}) => {
    if (payload.event === 'signedIn') router.push('/');
  });
  identifierField.value?.focus?.();
});

onBeforeUnmount(() => {
  if (hubListener) hubListener();
});
</script>

<template>
  <v-container class="fill-height d-flex align-center justify-center py-8">
    <div style="width: 100%; max-width: 480px;">

      <!-- Branding -->
      <div class="text-center mb-6">
        <div class="text-headline-medium font-weight-black">
          <span class="text-primary">{{ appTitleParts.primary }}</span> {{ appTitleParts.rest }}
        </div>
        <div class="text-body-large mt-2" :class="isWelcome ? 'text-success font-weight-medium' : 'text-medium-emphasis'">
          {{ isWelcome ? t('auth.login.welcomeSubtitle') : t('auth.login.subtitle') }}
        </div>
      </div>

      <v-card class="tactile-card" elevation="0">
        <v-card-text class="pa-6">

          <!-- Welcome banner after signup -->
          <v-alert
              v-if="isWelcome"
              class="mb-5"
              icon="mdi:party-popper"
              rounded="xl"
              type="success"
              variant="tonal"
          >
            {{ t('auth.login.welcomeAlert') }}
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

          <SocialLoginButtons
              :google-loading="socialLoading === 'google'"
              :facebook-loading="socialLoading === 'facebook'"
              @google="handleSocialSignIn('google')"
              @facebook="handleSocialSignIn('facebook')"
          />

          <!-- Login form -->
          <v-form @submit.prevent="handleSubmitLogin">
            <v-text-field
                ref="identifierField"
                v-model="identifier"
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
                :label="t('auth.login.password')"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                class="mb-2"
                prepend-inner-icon="mdi:lock-outline"
                rounded="xl"
                variant="outlined"
                @click:append-inner="showPassword = !showPassword"
            />

            <div class="d-flex justify-end mb-5">
              <router-link
                  class="text-primary font-weight-bold text-decoration-none text-body-medium"
                  to="/forgot-password"
              >
                {{ t('auth.login.forgotPasswordLink') }}
              </router-link>
            </div>

            <v-btn
                :disabled="!identifier.trim() || !password"
                :loading="loading"
                block

                color="primary"
                type="submit"
            >
              {{ t('auth.login.signIn') }}
            </v-btn>
          </v-form>

          <v-alert v-if="loginError" class="mt-5" rounded="xl" type="error" variant="tonal">
            {{ loginError }}
          </v-alert>
        </v-card-text>
      </v-card>

      <div class="text-center mt-6 text-body-medium">
        {{ t('auth.login.noAccount') }}
        <router-link class="text-primary font-weight-bold text-decoration-none ml-1" to="/signup">
          {{ t('auth.login.signUpLink') }}
        </router-link>
      </div>
    </div>
  </v-container>
</template>
