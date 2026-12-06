<script lang="ts" setup>
// @level L3-Humble
import {useI18n} from 'vue-i18n'
import {groupDefinitions, type CognitoGroup} from '@amplify/modules/users/auth/groups'
import {selfAssignableGroups} from '@/modules/users/composables/useOwnGroups'

const selected = defineModel<CognitoGroup[]>({required: true})

defineProps<{disabled?: boolean}>()

const {t} = useI18n()

function toggle(group: CognitoGroup, on: boolean | null) {
  const without = selected.value.filter((g) => g !== group)
  selected.value = on ? [...without, group] : without
}
</script>

<template>
  <fieldset class="m-0 min-w-0 border-0 p-0">
    <legend class="p-0 text-base font-bold">{{ t('groups.optIn.title') }}</legend>
    <p class="m-0 mt-1 text-sm text-medium-emphasis">{{ t('groups.optIn.hint') }}</p>

    <div class="mt-2 flex flex-col">
      <v-checkbox
          v-for="group in selfAssignableGroups"
          :key="group"
          :disabled="disabled"
          :label="t(`groups.optIn.${group === 'Cosplayer' ? 'cosplayer' : 'photographer'}`)"
          :model-value="selected.includes(group)"
          :prepend-icon="groupDefinitions[group].pill?.icon"
          density="comfortable"
          hide-details
          @update:model-value="toggle(group, $event)"
      />
    </div>

    <v-alert class="mt-3" density="compact" icon="mdi:information-outline" variant="tonal">
      {{ t('groups.optIn.notice') }}
    </v-alert>
  </fieldset>
</template>
