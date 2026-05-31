<script lang="ts" setup>
defineProps<{
  selected: boolean
  icon: string
  title: string
  subtitle?: string
  iconSize?: number
  iconText?: string
  iconColor?: string
  iconCount?: number
}>();

defineEmits<{
  select: []
}>();
</script>

<template>
  <v-card
      :class="['glass-card selectable-card', selected ? 'selectable-card--active' : '']"
      elevation="0"
      style="cursor: pointer;"
      @click="$emit('select')"
  >
    <v-card-text class="pa-4 text-center">
      <div class="mb-2">
        <span
            v-if="iconText"
            :class="(!iconColor && selected) ? 'text-primary' : ''"
            :style="iconColor ? {color: iconColor, fontSize: '26px', fontWeight: 'bold', letterSpacing: '-1px'} : {fontSize: '26px', fontWeight: 'bold', letterSpacing: '-1px'}"
        >{{ iconText }}</span>
        <div v-else-if="iconCount && iconCount > 1" class="d-flex justify-center gap-1">
          <v-icon
              v-for="n in iconCount"
              :key="n"
              :color="iconColor ?? (selected ? 'primary' : undefined)"
              :size="iconSize ?? 24"
              class="text-medium-emphasis"
          >{{ icon }}
          </v-icon>
        </div>
        <v-icon
            v-else
            :color="iconColor ?? (selected ? 'primary' : undefined)"
            :size="iconSize ?? 30"
            class="text-medium-emphasis"
        >{{ icon }}
        </v-icon>
      </div>
      <div class="font-weight-bold text-body-2">{{ title }}</div>
      <div v-if="subtitle" class="text-caption text-medium-emphasis mt-1">{{ subtitle }}</div>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.selectable-card {
  border: 2px solid transparent !important;
  transition: border-color 0.2s ease, transform 0.15s ease;
}

.selectable-card:hover {
  transform: translateY(-2px);
}

.selectable-card--active {
  border-color: rgb(var(--v-theme-primary)) !important;
}
</style>
