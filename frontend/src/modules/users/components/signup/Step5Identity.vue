<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue';
import {useI18n} from 'vue-i18n';

defineProps<{
  nickname: string;
  pronouns: string;
  nicknameErrorMessages?: string | string[];
  pronounsErrorMessages?: string | string[];
}>();

const emit = defineEmits<{
  'update:nickname': [value: string];
  'update:pronouns': [value: string];
}>();

const {t, tm} = useI18n();
const pronounOptions = computed(() => tm('profile.pronounOptions') as string[]);
const fieldRef = ref();
onMounted(() => fieldRef.value?.focus());
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:account-star-outline" size="56"/>
      <div class="text-headline-small font-weight-bold">{{ t('auth.signup.step5Title') }}</div>
      <div class="text-body-medium text-medium-emphasis mt-1">{{ t('auth.signup.step5Subtitle') }}</div>
    </div>

    <v-text-field
        ref="fieldRef"
        :error-messages="nicknameErrorMessages"
        :label="t('auth.signupWizard.nicknameLabel')"
        :model-value="nickname"
        class="mb-4"
        prepend-inner-icon="mdi:account-edit-outline"
        rounded="xl"
        variant="outlined"
        @update:model-value="emit('update:nickname', String($event ?? ''))"
    />

    <v-select
        :error-messages="pronounsErrorMessages"
        :items="pronounOptions"
        :label="t('auth.signupWizard.pronounsLabel')"
        :model-value="pronouns"
        prepend-inner-icon="mdi:account-heart-outline"
        rounded="xl"
        variant="outlined"
        @update:model-value="emit('update:pronouns', String($event ?? ''))"
    />
  </div>
</template>
