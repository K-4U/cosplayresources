<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import StoreNearMeFacet from '@/modules/stores/components/StoreNearMeFacet.vue'
import {useNearMe} from '@/modules/stores/composables/useNearMe'
import {WHERE_SHOP, WHERE_WEB} from '@/modules/stores/utils/whereToBuy'

const props = defineProps<{
  /** The picked values (`shop`, `web`). */
  selected: ReadonlySet<string>
  collapsed: boolean
  panelId: string
}>()
const emit = defineEmits<{toggle: [value: string]}>()

const {t} = useI18n()
const {active: nearMe} = useNearMe()

/** Near me asks for a shop on its own: the box shows it as ticked and can't be undone while it is on ("Stop near me" first). */
const shopChecked = computed(() => nearMe.value || props.selected.has(WHERE_SHOP))
</script>

<template>
  <div v-show="!collapsed" :id="panelId" :aria-label="t('stores.whereToBuy.heading')" class="flex flex-col gap-0.5" role="group">
    <label class="flex min-h-6 cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 text-sm hover:bg-line-strong/20 has-disabled:cursor-not-allowed">
      <input
          :checked="shopChecked"
          :disabled="nearMe"
          class="size-4 shrink-0 cursor-pointer accent-primary"
          type="checkbox"
          @change="emit('toggle', WHERE_SHOP)"
      />
      <v-icon size="16">mdi:map-marker-outline</v-icon>
      <span>{{ t('stores.whereToBuy.shop') }}</span>
    </label>

    <!-- Near me is a way to narrow the shops, so it only shows once shops are what you look for. -->
    <div v-if="shopChecked" class="my-1 ml-3 border-l-2 border-line-strong/50 pl-3">
      <StoreNearMeFacet/>
    </div>

    <label class="flex min-h-6 cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 text-sm hover:bg-line-strong/20 has-disabled:cursor-not-allowed has-disabled:text-disabled">
      <input
          :checked="!nearMe && selected.has(WHERE_WEB)"
          :disabled="nearMe"
          class="size-4 shrink-0 cursor-pointer accent-primary"
          type="checkbox"
          @change="emit('toggle', WHERE_WEB)"
      />
      <v-icon size="16">mdi:web</v-icon>
      <span>{{ t('stores.whereToBuy.web') }}</span>
    </label>
  </div>
</template>
