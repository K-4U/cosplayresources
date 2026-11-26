<script lang="ts" setup>
import {useI18n} from 'vue-i18n';
import {getEnabledAuthProviders} from '@amplify/shared/auth-providers';

const props = withDefaults(defineProps<{
  // Registry key of the provider whose redirect is in flight, if any.
  loadingProvider?: string | null;
}>(), {
  loadingProvider: null,
});

const emit = defineEmits<{
  select: [providerKey: string];
}>();

const {t} = useI18n();
const providers = getEnabledAuthProviders();
</script>

<template>
  <div class="mb-6">
    <div class="flex flex-col gap-3">
      <v-btn
          v-for="provider in providers"
          :key="provider.key"
          :aria-label="t('auth.socialLogin.continueWith', {provider: provider.label})"
          :loading="props.loadingProvider === provider.key"
          :prepend-icon="provider.icon"
          block
          class="justify-start px-4 min-h-[48px]"
          variant="outlined"
          @click="emit('select', provider.key)"
      >
        {{ t('auth.socialLogin.continueWith', {provider: provider.label}) }}
      </v-btn>
    </div>

    <div class="flex items-center mt-5">
      <v-divider aria-hidden="true"/>
      <span class="px-4 text-sm text-medium-emphasis whitespace-nowrap">
        {{ t('auth.socialLogin.divider') }}
      </span>
      <v-divider aria-hidden="true"/>
    </div>
  </div>
</template>
