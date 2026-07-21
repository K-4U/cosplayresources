<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'

const {t} = useI18n()
defineProps<{ modelValue: string | null }>()
const emit = defineEmits<{
  'update:modelValue': [string | null]
}>()

const types = computed(() => [
  {value: 'general', label: t('comments.typeGeneral'), icon: 'mdi:comment-outline'},
  {value: 'question', label: t('comments.typeQuestion'), icon: 'mdi:help-circle-outline'},
  {value: 'suggestion', label: t('comments.typeSuggestion'), icon: 'mdi:lightbulb-outline'},
  {value: 'warning', label: t('comments.typeWarning'), icon: 'mdi:alert-outline'},
])
</script>

<template>
  <div>
    <div class="text-body-small text-medium-emphasis mb-1">{{ t('comments.typePlaceholder') }}</div>
    <v-chip-group :model-value="modelValue" @update:model-value="emit('update:modelValue', $event as string | null)">
      <v-chip
          v-for="type in types"
          :key="type.value"
          :prepend-icon="type.icon"
          :value="type.value"
          filter
          selected-class="text-primary bg-primary-darken-4"
          size="small"
          variant="outlined"
      >{{ type.label }}
      </v-chip>
    </v-chip-group>
  </div>
</template>
