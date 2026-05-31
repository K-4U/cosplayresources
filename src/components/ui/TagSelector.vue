<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import type {Schema} from '../../../amplify/data/resource'

const props = defineProps<{
  modelValue: string[]
  tags: Schema['StoreTag']['type'][]
  label?: string
  errorMessages?: string | string[]
}>()

const emit = defineEmits<{
  'update:modelValue': [string[]]
}>()

const {t} = useI18n()
</script>

<template>
  <v-autocomplete
      :error-messages="errorMessages"
      :items="tags"
      :label="label ?? t('common.tags')"
      :model-value="modelValue"
      chips
      clearable
      closable-chips
      hide-details="auto"
      item-title="name"
      item-value="id"
      multiple
      variant="outlined"
      @update:model-value="emit('update:modelValue', $event as string[])"
  >
    <template #chip="{props: chipProps, item}">
      <v-chip
          :color="item.color || 'primary'"
          v-bind="chipProps"
          variant="tonal"
      >
        {{ item.name }}
      </v-chip>
    </template>
    <template #item="{props: itemProps, item}">
      <v-list-item v-bind="itemProps">
        <template #prepend>
          <span
              :style="item.color ? {background: item.color} : {}"
              class="tag-dot mr-3"
          />
        </template>
      </v-list-item>
    </template>
  </v-autocomplete>
</template>

<style scoped>
.tag-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  display: inline-block;
  background: rgb(var(--v-theme-primary));
  flex-shrink: 0;
}
</style>
