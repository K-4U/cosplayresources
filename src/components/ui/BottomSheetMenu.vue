<script lang="ts" setup>
/**
 * A `v-menu` on desktop, a bottom sheet on a phone. Same two slots as `v-menu`: `activator` (gets `props` to spread on
 * the trigger) and the menu content. `title` names the sheet; on desktop every other attribute goes to the `v-menu`.
 */
import {ref} from 'vue'
import {useDisplay} from 'vuetify'
import BottomSheetPanel from './BottomSheetPanel.vue'

defineOptions({inheritAttrs: false})

const props = withDefaults(defineProps<{
  title: string
  /** Close after a tap inside the content (what a list of actions wants). Off for e.g. a color picker. */
  closeOnContentClick?: boolean
}>(), {
  closeOnContentClick: true,
})

const {mobile} = useDisplay()
const open = ref(false)
const panel = ref<InstanceType<typeof BottomSheetPanel> | null>(null)

function onContentClick() {
  if (props.closeOnContentClick) open.value = false
}
</script>

<template>
  <v-bottom-sheet v-if="mobile" v-model="open" :aria-label="title" @after-enter="panel?.focusFirst()">
    <template #activator="{ props: activatorProps }">
      <slot :props="activatorProps" name="activator"/>
    </template>

    <BottomSheetPanel ref="panel" :title="title" @close="open = false">
      <!-- Menu rows are compact on desktop; give them a finger-sized (56px) target here. -->
      <v-defaults-provider :defaults="{VListItem: {minHeight: 56}}">
        <div @click="onContentClick">
          <slot/>
        </div>
      </v-defaults-provider>
    </BottomSheetPanel>
  </v-bottom-sheet>

  <v-menu v-else v-bind="$attrs" :close-on-content-click="closeOnContentClick">
    <template #activator="{ props: activatorProps }">
      <slot :props="activatorProps" name="activator"/>
    </template>

    <slot/>
  </v-menu>
</template>
