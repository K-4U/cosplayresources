<script lang="ts" setup>
import {computed} from 'vue';
import {useI18n} from 'vue-i18n';

const props = withDefaults(defineProps<{
  googleLoading?: boolean;
  facebookLoading?: boolean;
}>(), {
  googleLoading: false,
  facebookLoading: false,
});

const emit = defineEmits<{
  google: [];
  facebook: [];
}>();

const {t} = useI18n();

const googleLabel = computed(() => t('auth.socialLogin.continueWithGoogle'));
const facebookLabel = computed(() => t('auth.socialLogin.continueWithFacebook'));
</script>

<template>
  <div class="social-login-buttons mb-6">
    <div class="d-flex flex-column ga-3">
      <v-btn
          :aria-label="googleLabel"
          :loading="props.googleLoading"
          block
          class="justify-start px-4 social-login-button"
          prepend-icon="mdi:google"
          variant="outlined"
          @click="emit('google')"
      >
        {{ googleLabel }}
      </v-btn>

      <v-btn
          :aria-label="facebookLabel"
          :loading="props.facebookLoading"
          block
          class="justify-start px-4 social-login-button"
          prepend-icon="mdi:facebook"
          variant="outlined"
          @click="emit('facebook')"
      >
        {{ facebookLabel }}
      </v-btn>
    </div>

    <div class="d-flex align-center mt-5">
      <v-divider aria-hidden="true"/>
      <span class="px-4 text-body-medium text-medium-emphasis text-no-wrap">
        {{ t('auth.socialLogin.divider') }}
      </span>
      <v-divider aria-hidden="true"/>
    </div>
  </div>
</template>

<style scoped>
.social-login-button {
  min-height: 48px;
}
</style>
