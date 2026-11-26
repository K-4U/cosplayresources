<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'

interface MaterialRowTag {
  mappingId: string
  tagId: string | null
  name: string
  color?: string | null
  missing?: boolean
}

interface MaterialRow {
  name: string
  lower: string
  rowId: string
  isUnmapped: boolean
  tags: MaterialRowTag[]
}

const props = defineProps<{
  row: MaterialRow
  storeTags: Schema['StoreTag']['type'][]
  loading?: boolean
  removingMappingId?: string | null
  highlighted?: boolean
}>()

const emit = defineEmits<{
  'add-tags': [materialName: string, tagIds: string[]]
  'remove-tag': [mappingId: string]
}>()

const {t} = useI18n()
const pendingTagIds = ref<string[]>([])

const validTags = computed(() => props.row.tags.filter(tag => !tag.missing))
const mappedTagIds = computed(() => new Set(props.row.tags.map(tag => tag.tagId).filter((tagId): tagId is string => Boolean(tagId))))
const availableTags = computed(() => props.storeTags.filter(tag => !mappedTagIds.value.has(tag.id)))

function updatePendingTagIds(value: string[]) {
  const newTagIds = value.filter(tagId => !mappedTagIds.value.has(tagId))
  pendingTagIds.value = []
  if (!newTagIds.length) return
  emit('add-tags', props.row.name, [...new Set(newTagIds)])
}
</script>

<template>
  <v-card
      :id="row.rowId"
      :class="highlighted ? 'scroll-mt-[120px] outline-2 -outline-offset-2 outline-primary' : 'scroll-mt-[120px]'"
      tabindex="-1"
  >
    <v-card-text class="p-4 sm:p-5 flex flex-col gap-4">
      <div class="flex flex-wrap items-center gap-3">
        <div class="min-w-0 grow flex flex-col gap-1">
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="text-base font-medium">
              {{ row.name }}
            </h2>
            <v-chip v-if="row.isUnmapped" color="warning" size="small" variant="tonal">
              <v-icon icon="mdi:alert-circle-outline" start/>
              {{ t('admin.materials.unmappedBadge') }}
            </v-chip>
          </div>
          <p class="text-sm text-medium-emphasis">
            {{ validTags.length ? t('admin.materials.linkedTagsCount', {count: validTags.length}) : t('admin.materials.noLinkedTags') }}
          </p>
        </div>
      </div>

      <div v-if="row.tags.length" class="flex flex-wrap items-center gap-2">
        <v-chip
            v-for="tag in row.tags"
            :key="tag.mappingId"
            :color="tag.color || (tag.missing ? 'error' : 'primary')"
            class="[&_.v-chip__append]:ms-1"
            size="small"
            variant="tonal"
        >
          {{ tag.name }}
          <template #append>
            <ConfirmDialog
                :loading="removingMappingId === tag.mappingId"
                :message="t('admin.materials.removeTagConfirm', {tag: tag.name, material: row.name})"
                @confirm="emit('remove-tag', tag.mappingId)"
            >
              <template #activator="{props: dialogProps}">
                <v-btn
                    :aria-label="t('admin.materials.removeTagAriaLabel', {tag: tag.name, material: row.name})"
                    :loading="removingMappingId === tag.mappingId"
                    class="min-w-6"
                    density="compact"
                    icon="mdi:close"
                    size="x-small"
                    v-bind="dialogProps"
                    variant="text"
                    @click.stop
                />
              </template>
            </ConfirmDialog>
          </template>
        </v-chip>
      </div>

      <v-autocomplete
          :aria-label="t('admin.materials.addTagToMaterialAriaLabel', {material: row.name})"
          :disabled="loading"
          :items="availableTags"
          :label="t('admin.materials.addTag')"
          :model-value="pendingTagIds"
          :no-data-text="t('admin.materials.allTagsLinked')"
          :placeholder="t('admin.materials.addTagPlaceholder')"
          chips
          clearable
          closable-chips
          hide-details="auto"
          item-title="name"
          item-value="id"
          multiple
          variant="outlined"
          @update:model-value="updatePendingTagIds($event as string[])"
      >
        <template #chip="{props: chipProps, item}">
          <v-chip
              :color="item.color || 'primary'"
              v-bind="chipProps"
              variant="tonal"
          >
            {{ item.name }}
          </v-chip>
        </template>
        <template #item="{props: itemProps, item}">
          <v-list-item v-bind="itemProps">
            <template #prepend>
              <span
                  :style="item.color ? {background: item.color} : {}"
                  class="mr-3 inline-block size-2.5 shrink-0 rounded-full bg-primary"
              />
            </template>
          </v-list-item>
        </template>
      </v-autocomplete>
    </v-card-text>
  </v-card>
</template>
