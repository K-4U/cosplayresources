<script lang="ts" setup>
defineProps<{
  modelValue: string
}>();

defineEmits<{
  'update:modelValue': [value: string]
}>();
</script>

<template>
  <v-btn-toggle
      :model-value="modelValue"
      color="primary"
      mandatory
      rounded="lg"
      variant="outlined"
      @update:model-value="$emit('update:modelValue', $event as string)"
  >
    <v-btn icon="mdi-view-grid" size="small" value="grid"/>
    <v-btn icon="mdi-view-list" size="small" value="list"/>
  </v-btn-toggle>
</template>
