<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {formatAbsoluteDate} from '@/utils/dateFormat'
import type {DraftListItem} from '../useDraftRows'

defineProps<{
  items: DraftListItem[]
}>()

const {t, locale} = useI18n()
</script>

<template>
  <!-- Every draft of every kind, newest first. Deliberately plain: no filters, no sorting. -->
  <ul class="m-0 flex list-none flex-col gap-3 p-0">
    <li v-for="item in items" :key="`${item.type.entityType}-${item.entityId}`">
      <v-card
          :to="item.type.editPath(item.entityId)"
          class="transition-transform duration-150 hover:translate-x-1"
          variant="flat"
      >
        <div class="flex items-center gap-4 p-4">
          <div class="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-background/40">
            <v-icon color="primary" size="20">{{ item.type.icon }}</v-icon>
          </div>
          <div class="min-w-0 grow">
            <p class="m-0 truncate font-bold">{{ item.type.titleOf(item.payload) || t('drafts.untitled') }}</p>
            <p class="m-0 text-xs text-medium-emphasis">
              {{ t(item.type.labelKey) }}
              <template v-if="item.updatedAt"> · {{ t('drafts.my.edited', {date: formatAbsoluteDate(item.updatedAt, locale)}) }}</template>
            </p>
          </div>
          <v-chip :color="item.offline ? undefined : 'warning'" size="x-small" variant="tonal">
            {{ item.offline ? t('drafts.my.badge.offline') : item.isNew ? t('drafts.my.badge.new') : t('drafts.my.badge.changes') }}
          </v-chip>
        </div>
      </v-card>
    </li>
  </ul>
</template>
