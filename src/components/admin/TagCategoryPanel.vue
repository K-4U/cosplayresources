<script lang="ts" setup>
import ColorChip from '@/components/ui/ColorChip.vue'
import {useI18n} from 'vue-i18n'
import BottomSheetMenu from '@/components/ui/BottomSheetMenu.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'

interface TagRow {
  id: string
  name: string
  slug: string
  categoryId?: string | null
}

interface CategoryOption {
  id: string
  name: string
}

defineProps<{
  /** null represents the fixed "Uncategorized" bucket, which can't be renamed/deleted/reordered */
  category: {id: string; name: string; color?: string | null} | null
  tags: TagRow[]
  /** Other real categories a tag can be moved to via the fallback (non-drag) menu */
  categoryOptions: CategoryOption[]
  /** Tags here always have a category, so "Uncategorized" is no place to move one to. */
  categoryRequired?: boolean
  isDropTarget: boolean
  canMoveUp: boolean
  canMoveDown: boolean
}>()

const emit = defineEmits<{
  'panel-dragover': [DragEvent]
  'panel-dragleave': []
  'panel-drop': [DragEvent]
  'tag-drag-start': [tagId: string, event: DragEvent]
  'category-drag-start': [event: DragEvent]
  'drag-end': []
  'add-tag': []
  'edit-category': []
  'delete-category': []
  'move-up': []
  'move-down': []
  'edit-tag': [tagId: string]
  'merge-tag': [tagId: string]
  'delete-tag': [tagId: string]
  'move-tag-to-category': [tagId: string, categoryId: string | null]
}>()

const {t} = useI18n()
</script>

<template>
  <v-card
      :class="isDropTarget ? 'outline-2 outline-dashed outline-primary -outline-offset-2' : ''"
      class="mb-3"
      @dragleave="emit('panel-dragleave')"
      @dragover="emit('panel-dragover', $event)"
      @drop="emit('panel-drop', $event)"
  >
    <v-card-title class="flex items-center gap-2 py-2">
      <v-icon
          v-if="category"
          :aria-label="t('admin.content.dragToReorder')"
          class="cursor-grab"
          draggable="true"
          icon="mdi:drag"
          @dragend="emit('drag-end')"
          @dragstart="emit('category-drag-start', $event)"
      />
      <v-icon v-else color="medium-emphasis" icon="mdi:tag-off-outline"/>

      <span class="text-base font-medium">
        {{ category ? category.name : t('admin.content.uncategorized') }}
      </span>

      <v-chip class="ml-1" size="x-small" variant="tonal">{{ tags.length }}</v-chip>

      <v-spacer/>

      <v-btn variant="text"
          v-if="category"
          :aria-label="t('admin.content.add.tag.label')"
          :title="t('admin.content.add.tag.label')"
          density="comfortable"
          icon="mdi:plus"
          @click="emit('add-tag')"
      />

      <BottomSheetMenu v-if="category" :title="t('common.moreOptions')">
        <template #activator="{props: mp}">
          <v-btn :aria-label="t('common.moreOptions')" variant="text" density="comfortable" icon="mdi:dots-vertical" v-bind="mp"/>
        </template>
        <v-list density="compact">
          <v-list-item
              :disabled="!canMoveUp"
              :title="t('admin.content.move.up')"
              prepend-icon="mdi:arrow-up"
              @click="emit('move-up')"
          />
          <v-list-item
              :disabled="!canMoveDown"
              :title="t('admin.content.move.down')"
              prepend-icon="mdi:arrow-down"
              @click="emit('move-down')"
          />
          <v-list-item :title="t('admin.content.edit.category')" prepend-icon="mdi:pencil" @click="emit('edit-category')"/>
          <ConfirmDialog v-if="tags.length === 0" :message="t('admin.content.delete.category.confirm')" @confirm="emit('delete-category')">
            <template #activator="{props: dp}">
              <v-list-item :title="t('common.delete')" base-color="error" prepend-icon="mdi:delete" v-bind="dp"/>
            </template>
          </ConfirmDialog>
          <v-list-item
              v-else
              :subtitle="t('admin.content.category.deleteBlocked')"
              :title="t('common.delete')"
              base-color="error"
              disabled
              prepend-icon="mdi:delete"
          />
        </v-list>
      </BottomSheetMenu>
    </v-card-title>

    <v-divider/>

    <v-card-text>
      <div class="flex flex-wrap gap-2">
        <div
            v-for="tag in tags"
            :key="tag.id"
            class="flex items-center gap-1"
            draggable="true"
            @dragend="emit('drag-end')"
            @dragstart="emit('tag-drag-start', tag.id, $event)"
        >
          <ColorChip :fill="category?.color" class="cursor-grab" size="small">
            {{ tag.name }}
          </ColorChip>
          <BottomSheetMenu :title="tag.name">
            <template #activator="{props: mp}">
              <v-btn :aria-label="t('common.moreOptions')" variant="text" density="compact" icon="mdi:dots-vertical" size="small" v-bind="mp"/>
            </template>
            <v-list density="compact">
              <v-list-item :title="t('admin.content.edit.tag')" prepend-icon="mdi:pencil" @click="emit('edit-tag', tag.id)"/>
              <v-list-subheader>{{ t('admin.content.move.toCategory') }}</v-list-subheader>
              <v-list-item
                  v-if="category !== null && !categoryRequired"
                  :title="t('admin.content.uncategorized')"
                  prepend-icon="mdi:folder-move-outline"
                  @click="emit('move-tag-to-category', tag.id, null)"
              />
              <v-list-item
                  v-for="option in categoryOptions"
                  :key="option.id"
                  :title="option.name"
                  prepend-icon="mdi:folder-move-outline"
                  @click="emit('move-tag-to-category', tag.id, option.id)"
              />
              <v-divider/>
              <v-list-item :title="t('admin.content.merge.menu')" prepend-icon="mdi:merge" @click="emit('merge-tag', tag.id)"/>
              <v-list-item :title="t('common.delete')" base-color="error" prepend-icon="mdi:delete" @click="emit('delete-tag', tag.id)"/>
            </v-list>
          </BottomSheetMenu>
        </div>

        <span v-if="tags.length === 0" class="text-xs text-medium-emphasis italic">
          {{ t('admin.content.no.tags.inCategory') }}
        </span>
      </div>
    </v-card-text>
  </v-card>
</template>
