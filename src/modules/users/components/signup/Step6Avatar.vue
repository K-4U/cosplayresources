<script lang="ts" setup>
import {computed, onBeforeUnmount, ref, watch} from 'vue';
import {useI18n} from 'vue-i18n';

const props = defineProps<{
  customAvatarFile: File | null;
  defaultAvatarPreview: string;
  initialAvatarPreview?: string;
  autofocus?: boolean;
  active?: boolean;
}>();

const emit = defineEmits<{
  'update:customAvatarFile': [value: File | null];
}>();

const {t} = useI18n();
const fileInputRef = ref<HTMLInputElement | null>(null);
const uploadButtonRef = ref<{ focus?: () => void } | null>(null);
const customAvatarPreview = ref('');

const previewSrc = computed(() => customAvatarPreview.value || props.initialAvatarPreview || props.defaultAvatarPreview);
const usingProviderAvatar = computed(() => Boolean(props.initialAvatarPreview) && !props.customAvatarFile);
const canRevertToProviderAvatar = computed(() => Boolean(props.initialAvatarPreview) && Boolean(props.customAvatarFile));

function clearCustomAvatarPreview() {
  if (customAvatarPreview.value) {
    URL.revokeObjectURL(customAvatarPreview.value);
    customAvatarPreview.value = '';
  }
}

function onAvatarFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  emit('update:customAvatarFile', file);
  input.value = '';
}

watch(
    () => props.customAvatarFile,
    (file) => {
      clearCustomAvatarPreview();
      if (file) {
        customAvatarPreview.value = URL.createObjectURL(file);
      }
    },
    {immediate: true},
);

watch(
    () => props.active,
    (active) => {
      if (props.autofocus && active) {
        uploadButtonRef.value?.focus?.();
      }
    },
    {immediate: true},
);

onBeforeUnmount(() => {
  clearCustomAvatarPreview();
});
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:camera-account" size="56"/>
      <div class="text-2xl font-heading font-bold">{{ t('auth.signup.step6Title') }}</div>
      <div class="text-sm text-medium-emphasis mt-1">{{ t('auth.signup.step6Subtitle') }}</div>
    </div>

    <div class="text-center mb-6">
      <div class="inline-block relative rounded-[2px] border border-line bg-surface p-1" style="border-radius: 50% !important;">
        <v-avatar size="120">
          <v-img :alt="t('auth.signupWizard.avatarPreview')" :src="previewSrc" cover/>
        </v-avatar>
      </div>
    </div>

    <input
        ref="fileInputRef"
        accept="image/*"
        class="hidden"
        type="file"
        @change="onAvatarFileChange"
    >

    <v-btn
        ref="uploadButtonRef"
        block
        class="mb-3"
        color="primary"
        prepend-icon="mdi:upload"
        variant="tonal"
        @click="fileInputRef?.click()"
    >
      {{ customAvatarFile ? t('auth.signup.avatarChange') : t('auth.signup.avatarUpload') }}
    </v-btn>

    <v-btn
        v-if="canRevertToProviderAvatar"
        block
        class="mb-3"
        prepend-icon="mdi:account-reactivate"
        variant="text"
        @click="emit('update:customAvatarFile', null)"
    >
      {{ t('auth.signup.avatarUseProvider') }}
    </v-btn>

    <p v-if="usingProviderAvatar" aria-live="polite" class="text-sm text-center mb-2">
      {{ t('auth.signup.avatarFromProvider') }}
    </p>

    <p class="text-xs text-center text-medium-emphasis">
      {{ t('auth.signup.avatarHint') }}
    </p>
  </div>
</template>
