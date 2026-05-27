<script lang="ts" setup>
import {computed} from 'vue';

const props = defineProps<{
  src?: string | null
  name?: string | null
  size?: number | string
  color?: string
}>();

const initials = computed(() => {
  const source = (props.name ?? '').trim().replace(/^@/, '');
  if (!source) return '?';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return parts.slice(0, 2).map(p => p[0]).join('').toUpperCase();
});
</script>

<template>
  <v-avatar :color="color ?? 'primary'" :size="size ?? 40">
    <v-img v-if="src" :src="src" cover/>
    <span v-else class="font-weight-bold text-white" style="font-size: 0.8em;">{{ initials }}</span>
  </v-avatar>
</template>
