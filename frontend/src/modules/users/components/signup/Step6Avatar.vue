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
      <div class="text-headline-small font-weight-bold">{{ t('auth.signup.step6Title') }}</div>
      <div class="text-body-medium text-medium-emphasis mt-1">{{ t('auth.signup.step6Subtitle') }}</div>
    </div>

    <div class="text-center mb-6">
      <div class="d-inline-block tactile-card pa-1" style="border-radius: 50% !important;">
        <v-avatar size="120">
          <v-img :alt="t('auth.signupWizard.avatarPreview')" :src="previewSrc" cover/>
        </v-avatar>
      </div>
    </div>

    <input
        ref="fileInputRef"
        accept="image/*"
        class="d-none"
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

    <p class="text-body-small text-center text-medium-emphasis">
      {{ t('auth.signup.avatarHint') }}
    </p>
  </div>
</template>
