<script setup lang="ts">
import {ref, onMounted, onBeforeUnmount} from 'vue';
import {Hub} from 'aws-amplify/utils';
import {useI18n} from 'vue-i18n';
import {useRoute, useRouter} from 'vue-router';
import {useLogin} from '../modules/auth/composables/useLogin';

const {t} = useI18n();
const router = useRouter();
const route = useRoute();
const {identifier, password, loading, socialLoading, error, socialProviders, submitLogin, loginWithProvider} = useLogin();

const showPassword = ref(false);
const isWelcome = route.query.welcome === '1';

let hubListener: (() => void) | null = null;

onMounted(() => {
  hubListener = Hub.listen('auth', ({payload}) => {
    if (payload.event === 'signedIn') router.push('/');
  });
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
        <div class="text-h4 font-weight-black">
          <span class="text-primary">Cosplay</span> Resources
        </div>
        <div class="text-body-1 mt-2" :class="isWelcome ? 'text-success font-weight-medium' : 'text-medium-emphasis'">
          {{ isWelcome ? t('auth.login.welcomeSubtitle') : t('auth.login.subtitle') }}
        </div>
      </div>

      <v-card class="glass-card" elevation="0">
        <v-card-text class="pa-6">

          <!-- Welcome banner after signup -->
          <v-alert
              v-if="isWelcome"
              class="mb-5"
              icon="mdi-party-popper"
              rounded="xl"
              type="success"
              variant="tonal"
          >
            {{ t('auth.login.welcomeAlert') }}
          </v-alert>

          <!-- Login form -->
          <v-form @submit.prevent="submitLogin">
            <v-text-field
                v-model="identifier"
                :label="t('auth.login.usernameOrEmail')"
                autocomplete="username"
                autofocus
                class="mb-2"
                prepend-inner-icon="mdi-account-outline"
                rounded="xl"
                variant="outlined"
            />

            <v-text-field
                v-model="password"
                :append-inner-icon="showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
                :label="t('auth.login.password')"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                class="mb-5"
                prepend-inner-icon="mdi-lock-outline"
                rounded="xl"
                variant="outlined"
                @click:append-inner="showPassword = !showPassword"
            />

            <v-btn
                :disabled="!identifier.trim() || !password"
                :loading="loading"
                block
                class="text-none font-weight-bold"
                color="primary"
                rounded="xl"
                size="large"
                type="submit"
                variant="flat"
            >
              {{ t('auth.login.signIn') }}
            </v-btn>
          </v-form>

          <!-- Social providers (only rendered when any are enabled) -->
          <template v-if="socialProviders.length > 0">
            <div class="d-flex align-center my-5">
              <v-divider/>
              <span class="text-body-2 text-medium-emphasis px-4 text-no-wrap">{{ t('common.orContinueWith') }}</span>
              <v-divider/>
            </div>

            <div class="d-flex flex-column ga-3">
              <v-btn
                  v-for="provider in socialProviders"
                  :key="provider.amplifyName"
                  :loading="socialLoading === provider.amplifyName"
                  :prepend-icon="provider.icon"
                  block
                  class="text-none"
                  rounded="xl"
                  size="large"
                  variant="tonal"
                  @click="loginWithProvider(provider.amplifyName)"
              >
                {{ provider.label }}
              </v-btn>
            </div>
          </template>

          <v-alert v-if="error" class="mt-5" rounded="xl" type="error" variant="tonal">
            {{ error }}
          </v-alert>
        </v-card-text>
      </v-card>

      <div class="text-center mt-6 text-body-2">
        {{ t('auth.login.noAccount') }}
        <router-link class="text-primary font-weight-bold text-decoration-none ml-1" to="/signup">
          {{ t('auth.login.signUpLink') }}
        </router-link>
      </div>
    </div>
  </v-container>
</template>

