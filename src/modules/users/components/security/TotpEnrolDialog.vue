<script lang="ts" setup>
/** The setup steps in a dialog, or in a bottom sheet on a phone (like every other popup of the site). */
import {watch} from 'vue'
import {useDisplay} from 'vuetify'
import TotpEnrolSteps from '@/modules/users/components/security/TotpEnrolSteps.vue'
import {useTotp} from '@/modules/users/composables/useTotp'

const open = defineModel<boolean>({default: false})
const emit = defineEmits<{ done: [] }>()
const {smAndDown} = useDisplay()
const {cancelSetup} = useTotp()

// Esc, a click outside and Cancel all end the same way: the half-made secret is dropped.
watch(open, (isOpen) => {
  if (!isOpen) cancelSetup()
})

function finish() {
  open.value = false
  emit('done')
}
</script>

<template>
  <v-bottom-sheet v-if="smAndDown" v-model="open" aria-labelledby="totp-setup-title" inset>
    <v-card class="max-h-[90vh] overflow-y-auto p-6">
      <TotpEnrolSteps v-if="open" @cancel="open = false" @done="finish"/>
    </v-card>
  </v-bottom-sheet>
  <v-dialog v-else v-model="open" aria-labelledby="totp-setup-title" max-width="640">
    <v-card class="p-8">
      <TotpEnrolSteps v-if="open" @cancel="open = false" @done="finish"/>
    </v-card>
  </v-dialog>
</template>
