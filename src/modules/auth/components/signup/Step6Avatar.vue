<script lang="ts" setup>
import {computed, onBeforeUnmount, ref, watch} from 'vue';
import {useI18n} from 'vue-i18n';

const props = defineProps<{
  customAvatarFile: File | null;
  defaultAvatarPreview: string;
}>();

const emit = defineEmits<{
  'update:customAvatarFile': [value: File | null];
}>();

const {t} = useI18n();
const fileInputRef = ref<HTMLInputElement | null>(null);
const customAvatarPreview = ref('');

const previewSrc = computed(() => customAvatarPreview.value || props.defaultAvatarPreview);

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

onBeforeUnmount(() => {
  clearCustomAvatarPreview();
});
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi-camera-account" size="56"/>
      <div class="text-h5 font-weight-bold">{{ t('auth.signup.step6Title') }}</div>
      <div class="text-body-2 text-medium-emphasis mt-1">{{ t('auth.signup.step6Subtitle') }}</div>
    </div>

    <div class="text-center mb-6">
      <div class="d-inline-block glass-card pa-1" style="border-radius: 50%;">
        <v-avatar size="120">
          <v-img :src="previewSrc" cover/>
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
        block
        class="mb-3 text-none"
        color="primary"
        prepend-icon="mdi-upload"
        rounded="xl"
        variant="tonal"
        @click="fileInputRef?.click()"
    >
      {{ customAvatarFile ? t('auth.signup.avatarChange') : t('auth.signup.avatarUpload') }}
    </v-btn>

    <p class="text-caption text-center text-medium-emphasis">
      {{ t('auth.signup.avatarHint') }}
    </p>
  </div>
</template>
