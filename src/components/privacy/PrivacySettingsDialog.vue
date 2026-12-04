<script lang="ts" setup>
/**
 * The Privacy settings panel: a dialog on desktop, a bottom sheet on a phone, with one content component. Mounted once
 * (App.vue); opened with `usePrivacySettings().open()` from the footer, the cookies page and the actions dialog. Closing
 * puts focus back on whatever opened it.
 */
import {ref} from 'vue'
import {useDisplay} from 'vuetify'
import {useI18n} from 'vue-i18n'
import {usePrivacySettings} from '@/composables/usePrivacySettings'
import BottomSheetPanel from '@/components/ui/BottomSheetPanel.vue'
import PrivacySettingsContent from './PrivacySettingsContent.vue'

const {t} = useI18n()
const {mobile} = useDisplay()
const {isOpen, close} = usePrivacySettings()
const panel = ref<InstanceType<typeof BottomSheetPanel> | null>(null)

function onUpdate(open: boolean) {
  if (!open) close()
}
</script>

<template>
  <v-bottom-sheet
      v-if="mobile"
      :aria-label="t('privacySettings.title')"
      :model-value="isOpen"
      @after-enter="panel?.focusFirst()"
      @update:model-value="onUpdate"
  >
    <BottomSheetPanel ref="panel" :title="t('privacySettings.title')" @close="close()">
      <PrivacySettingsContent @navigate="close()"/>
    </BottomSheetPanel>
  </v-bottom-sheet>

  <v-dialog
      v-else
      :aria-label="t('privacySettings.title')"
      :model-value="isOpen"
      max-width="560"
      @after-enter="panel?.focusFirst()"
      @update:model-value="onUpdate"
  >
    <BottomSheetPanel ref="panel" :title="t('privacySettings.title')" @close="close()">
      <PrivacySettingsContent @navigate="close()"/>
    </BottomSheetPanel>
  </v-dialog>
</template>
