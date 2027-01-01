<script lang="ts" setup>
import {computed} from 'vue'

/** A chip filled completely with a tag's color. Without a color it keeps the theme's look. Takes everything `v-chip` takes. */
const props = defineProps<{ fill?: string | null }>()

/** Black or white, whichever reads best on the fill: one of the two always reaches the 4.5:1 of WCAG AA. */
function textOn(hex: string) {
  const [red, green, blue] = [1, 3, 5].map(start => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? '#000000' : '#FFFFFF'
}

// `!important`, because the theme gives every chip its own fill and text color that way.
const style = computed(() => props.fill && /^#[0-9a-f]{6}$/i.test(props.fill)
    ? {backgroundColor: `${props.fill} !important`, borderColor: `${props.fill} !important`, color: `${textOn(props.fill)} !important`}
    : undefined)
</script>

<template>
  <v-chip :style="style" :variant="style ? 'flat' : 'tonal'">
    <template v-for="(_, name) in $slots" :key="name" #[name]>
      <slot :name="name"/>
    </template>
  </v-chip>
</template>
