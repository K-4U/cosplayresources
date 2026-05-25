<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue';
import {useI18n} from 'vue-i18n';

defineProps<{
  cosplayName: string;
  pronouns: string;
}>();

const emit = defineEmits<{
  'update:cosplayName': [value: string];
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
      <v-icon class="mb-4" color="primary" icon="mdi-account-star-outline" size="56"/>
      <div class="text-h5 font-weight-bold">{{ t('auth.signup.step5Title') }}</div>
      <div class="text-body-2 text-medium-emphasis mt-1">{{ t('auth.signup.step5Subtitle') }}</div>
    </div>

    <v-text-field
        ref="fieldRef"
        :label="t('auth.signupWizard.nameLabel')"
        :model-value="cosplayName"
        class="mb-4"
        prepend-inner-icon="mdi-account-edit-outline"
        rounded="xl"
        variant="outlined"
        @update:model-value="emit('update:cosplayName', String($event ?? ''))"
    />

    <v-select
        :items="pronounOptions"
        :label="t('auth.signupWizard.pronounsLabel')"
        :model-value="pronouns"
        prepend-inner-icon="mdi-account-heart-outline"
        rounded="xl"
        variant="outlined"
        @update:model-value="emit('update:pronouns', String($event ?? ''))"
    />
  </div>
</template>
