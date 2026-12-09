<script lang="ts" setup>
import {ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {DraftSession} from '../useDraftSession'

const props = defineProps<{ session: DraftSession }>()

const {t} = useI18n()
/** Discarding is destructive, so it takes a second click inside the dialog. */
const confirmingDiscard = ref(false)

watch(() => props.session.leaveDialog.value, () => {
  confirmingDiscard.value = false
})
</script>

<template>
  <!-- Unpublished changes: keep the draft (default), keep editing, or discard (asks once more). -->
  <v-dialog
      :model-value="session.leaveDialog.value === 'changes'"
      aria-labelledby="draft-leave-title"
      max-width="800"
      persistent
  >
    <v-card>
      <v-card-title class="p-6 pb-2">
        <h2 id="draft-leave-title" class="text-[22px] leading-7 font-heading whitespace-normal">
          {{ confirmingDiscard ? t('drafts.discard.sure.title') : t('drafts.leave.changes.title') }}
        </h2>
      </v-card-title>
      <v-card-text class="px-6 pt-0 pb-0 text-base">
        {{ confirmingDiscard ? t('drafts.discard.sure.body') : t('drafts.leave.changes.body') }}
      </v-card-text>

      <!-- One row from md up, where Dutch labels fit too (destructive on the left, the safe ones on the right); stacked below that, safe default on top. -->
      <div class="flex flex-col-reverse gap-3 p-6 md:flex-row md:flex-wrap md:items-center md:justify-end">
        <template v-if="!confirmingDiscard">
          <v-btn class="md:mr-auto max-md:w-full" color="error" prepend-icon="mdi:delete-outline" @click="confirmingDiscard = true">
            {{ t('drafts.discard.changes.label') }}
          </v-btn>
          <v-btn class="max-md:w-full" prepend-icon="mdi:pencil-outline" @click="session.choose('stay')">
            {{ t('drafts.keep.editing') }}
          </v-btn>
          <v-btn autofocus class="max-md:w-full" color="primary" prepend-icon="mdi:content-save-outline" @click="session.choose('keep')">
            {{ t('drafts.keep.draft') }}
          </v-btn>
        </template>
        <template v-else>
          <v-btn class="max-md:w-full" prepend-icon="mdi:arrow-left" @click="confirmingDiscard = false">
            {{ t('drafts.back') }}
          </v-btn>
          <v-btn class="max-md:w-full" color="error" prepend-icon="mdi:delete-outline" @click="session.choose('discard')">
            {{ t('drafts.discard.yes') }}
          </v-btn>
        </template>
      </div>
    </v-card>
  </v-dialog>

  <!-- A save failed: leaving would lose the changes in this tab. -->
  <v-dialog
      :model-value="session.leaveDialog.value === 'failed'"
      aria-labelledby="draft-leave-failed-title"
      max-width="800"
      persistent
  >
    <v-card>
      <v-card-title class="p-6 pb-2">
        <h2 id="draft-leave-failed-title" class="text-[22px] leading-7 font-heading whitespace-normal">{{ t('drafts.leave.failed.title') }}</h2>
      </v-card-title>
      <v-card-text class="px-6 pt-0 pb-0 text-base">{{ t('drafts.leave.failed.body') }}</v-card-text>
      <div class="flex flex-col-reverse gap-3 p-6 md:flex-row md:flex-wrap md:items-center md:justify-end">
        <v-btn class="md:mr-auto max-md:w-full" color="error" prepend-icon="mdi:logout" @click="session.choose('keep')">
          {{ t('drafts.leave.anyway') }}
        </v-btn>
        <v-btn autofocus class="max-md:w-full" color="primary" prepend-icon="mdi:pencil-outline" @click="session.choose('stay')">
          {{ t('drafts.keep.editing') }}
        </v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
