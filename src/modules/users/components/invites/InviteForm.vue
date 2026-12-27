<script lang="ts" setup>
import {ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {INVITE_NOTE_MAX_LENGTH} from '@amplify/modules/users/invites/invite-code'

defineProps<{loading: boolean}>()
const emit = defineEmits<{create: [note: string]}>()

const {t} = useI18n()
const note = ref('')

/** The page empties the field once the invite exists; a failed attempt keeps the note. */
defineExpose({clear: () => { note.value = '' }})
</script>

<template>
  <v-card class="p-6">
    <h2 class="mt-0 mb-4 text-xl font-heading font-bold">{{ t('admin.invites.create.title') }}</h2>
    <v-form class="flex flex-col gap-4 md:flex-row md:items-start" @submit.prevent="emit('create', note)">
      <v-text-field
          v-model="note"
          :hint="t('admin.invites.create.noteHint')"
          :label="t('admin.invites.create.note')"
          :maxlength="INVITE_NOTE_MAX_LENGTH"
          autocomplete="off"
          class="w-full"
          persistent-hint
          variant="outlined"
      />
      <v-btn :loading="loading" class="shrink-0 md:mt-6" color="primary" prepend-icon="mdi:plus" type="submit">
        {{ t('admin.invites.create.submit') }}
      </v-btn>
    </v-form>
  </v-card>
</template>
