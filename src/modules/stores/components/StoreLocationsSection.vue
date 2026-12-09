<script lang="ts" setup>
import {ref, useTemplateRef} from 'vue'
import {useI18n} from 'vue-i18n'
import EditorSection from '@/components/ui/EditorSection.vue'
import StoreLocationForm from '@/modules/stores/components/StoreLocationForm.vue'
import StoreLocationRow from '@/modules/stores/components/StoreLocationRow.vue'
import type {LocationRecord, NewLocation} from '@/modules/stores/composables/useStoreLocations'

defineProps<{
  locations: LocationRecord[]
  /** False until the store has a name: a shop needs a store to belong to, so the first one saves the draft. */
  ready: boolean
  busy?: boolean
  /** What the server refused, worded for the person. */
  error?: string
  /** "A store needs a website or a shop": shown here, because this is where the person fixes it. */
  urlError?: string
}>()

const emit = defineEmits<{ add: [location: NewLocation]; remove: [id: string] }>()

const {t} = useI18n()
const form = useTemplateRef<InstanceType<typeof StoreLocationForm>>('form')
const confirming = ref<LocationRecord | null>(null)

defineExpose({reset: () => form.value?.reset(), focus: () => document.getElementById('store-locations-heading')?.scrollIntoView({behavior: 'smooth', block: 'center'})})
</script>

<template>
  <EditorSection :title="t('stores.locations.editor.title')" icon="mdi:storefront-outline">
    <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ t('stores.locations.editor.hint') }}</p>

    <v-alert v-if="urlError" class="mb-4" density="compact" type="error" variant="tonal">{{ urlError }}</v-alert>

    <ul v-if="locations.length" class="m-0 mb-5 flex list-none flex-col gap-2 p-0">
      <StoreLocationRow
          v-for="location in locations"
          :key="location.id"
          :location="location"
          removable
          @remove="confirming = location"
      />
    </ul>
    <p v-else class="m-0 mb-5 rounded-lg border border-dashed border-line-strong p-3 text-sm text-medium-emphasis">{{ t('stores.locations.editor.empty') }}</p>

    <v-alert v-if="!ready" class="mb-4" density="compact" type="info" variant="tonal">{{ t('stores.locations.nameFirst') }}</v-alert>
    <div :class="!ready ? 'pointer-events-none opacity-60' : ''" :inert="!ready">
      <h3 class="m-0 mb-3 text-base font-semibold">{{ t('stores.locations.add.heading') }}</h3>
      <StoreLocationForm ref="form" :busy="busy" :error="error" :submit-label="t('stores.locations.add.button')" @submit="emit('add', $event)"/>
    </div>

    <v-dialog :model-value="!!confirming" max-width="420" @update:model-value="confirming = null">
      <v-card v-if="confirming" class="p-6">
        <h2 class="m-0 mb-2 text-lg font-bold">{{ t('stores.locations.remove.title') }}</h2>
        <p class="m-0 mb-5 text-sm text-medium-emphasis">{{ t('stores.locations.remove.text', {name: confirming.label || confirming.city}) }}</p>
        <div class="flex justify-end gap-2">
          <v-btn @click="confirming = null">{{ t('common.cancel') }}</v-btn>
          <v-btn color="error" prepend-icon="mdi:delete-outline" @click="emit('remove', confirming.id); confirming = null">{{ t('common.delete') }}</v-btn>
        </div>
      </v-card>
    </v-dialog>
  </EditorSection>
</template>
