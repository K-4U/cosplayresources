<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue';
import {useI18n} from 'vue-i18n';
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'
import GroupOptIn from '@/modules/users/components/groups/GroupOptIn.vue'
import type {CognitoGroup} from '@amplify/modules/users/auth/groups'

defineProps<{
  nicknameErrorMessages?: string;
  pronounsErrorMessages?: string;
}>();

const nickname = defineModel<string>('nickname', {required: true});
const pronouns = defineModel<string>('pronouns', {required: true});
const groups = defineModel<CognitoGroup[]>('groups', {required: true});

const {t, tm} = useI18n();
const pronounOptions = computed(() => tm('profile.pronounOptions') as string[]);
const fieldRef = ref();
onMounted(() => fieldRef.value?.focus());
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:account-star-outline" size="56"/>
      <div class="text-2xl font-heading font-bold">{{ t('auth.signup.step5Title') }}</div>
      <div class="text-sm text-medium-emphasis mt-1">{{ t('auth.signup.step5Subtitle') }}</div>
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
        @update:model-value="nickname = String($event ?? '')"
    />

    <BottomSheetSelect
        :error-messages="pronounsErrorMessages"
        :items="pronounOptions"
        :label="t('auth.signupWizard.pronounsLabel')"
        :model-value="pronouns"
        prepend-inner-icon="mdi:account-heart-outline"
        rounded="xl"
        variant="outlined"
        @update:model-value="pronouns = String($event ?? '')"
    />

    <GroupOptIn v-model="groups" class="mt-6"/>
  </div>
</template>
