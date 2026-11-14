<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'

interface TagRow {
  id: string
  name: string
  slug: string
  color?: string | null
  categoryId?: string | null
}

interface CategoryOption {
  id: string
  name: string
}

const props = defineProps<{
  /** null represents the fixed "Uncategorized" bucket, which can't be renamed/deleted/reordered */
  category: {id: string; name: string} | null
  tags: TagRow[]
  /** Other real categories a tag can be moved to via the fallback (non-drag) menu */
  categoryOptions: CategoryOption[]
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
  'delete-tag': [tagId: string]
  'move-tag-to-category': [tagId: string, categoryId: string | null]
}>()

const {t} = useI18n()
</script>

<template>
  <v-card
      :class="{'tag-panel--drop-active': isDropTarget}"
      class="tag-panel mb-3 tactile-card"
      elevation="0"
      @dragleave="emit('panel-dragleave')"
      @dragover="emit('panel-dragover', $event)"
      @drop="emit('panel-drop', $event)"
  >
    <v-card-title class="d-flex align-center ga-2 py-2">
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

      <span class="text-body-large font-weight-medium">
        {{ category ? category.name : t('admin.content.uncategorized') }}
      </span>

      <v-chip class="ml-1" size="x-small" variant="tonal">{{ tags.length }}</v-chip>

      <v-spacer/>

      <v-btn
          v-if="category"
          :title="t('admin.content.addTag')"
          density="comfortable"
          icon="mdi:plus"
          variant="text"
          @click="emit('add-tag')"
      />

      <v-menu v-if="category">
        <template #activator="{props: mp}">
          <v-btn density="comfortable" icon="mdi:dots-vertical" v-bind="mp" variant="text"/>
        </template>
        <v-list density="compact">
          <v-list-item
              :disabled="!canMoveUp"
              :title="t('admin.content.moveUp')"
              prepend-icon="mdi:arrow-up"
              @click="emit('move-up')"
          />
          <v-list-item
              :disabled="!canMoveDown"
              :title="t('admin.content.moveDown')"
              prepend-icon="mdi:arrow-down"
              @click="emit('move-down')"
          />
          <v-list-item :title="t('admin.content.editCategory')" prepend-icon="mdi:pencil" @click="emit('edit-category')"/>
          <v-list-item
              v-if="tags.length === 0"
              :title="t('common.delete')"
              base-color="error"
              prepend-icon="mdi:delete"
              @click="emit('delete-category')"
          />
          <v-list-item
              v-else
              :subtitle="t('admin.content.categoryDeleteBlocked')"
              :title="t('common.delete')"
              base-color="error"
              disabled
              prepend-icon="mdi:delete"
          />
        </v-list>
      </v-menu>
    </v-card-title>

    <v-divider/>

    <v-card-text>
      <div class="d-flex flex-wrap ga-2">
        <div
            v-for="tag in tags"
            :key="tag.id"
            class="tag-row d-flex align-center ga-1"
            draggable="true"
            @dragend="emit('drag-end')"
            @dragstart="emit('tag-drag-start', tag.id, $event)"
        >
          <v-chip :color="tag.color || 'primary'" class="cursor-grab" size="small" variant="tonal">
            {{ tag.name }}
          </v-chip>
          <v-menu>
            <template #activator="{props: mp}">
              <v-btn density="compact" icon="mdi:dots-vertical" size="small" v-bind="mp" variant="text"/>
            </template>
            <v-list density="compact">
              <v-list-item :title="t('admin.content.editTag')" prepend-icon="mdi:pencil" @click="emit('edit-tag', tag.id)"/>
              <v-list-subheader>{{ t('admin.content.moveToCategory') }}</v-list-subheader>
              <v-list-item
                  v-if="category !== null"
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
              <ConfirmDialog :message="t('admin.content.deleteTagConfirm')" @confirm="emit('delete-tag', tag.id)">
                <template #activator="{props: dp}">
                  <v-list-item :title="t('common.delete')" base-color="error" prepend-icon="mdi:delete" v-bind="dp"/>
                </template>
              </ConfirmDialog>
            </v-list>
          </v-menu>
        </div>

        <span v-if="tags.length === 0" class="text-body-small text-medium-emphasis font-italic">
          {{ t('admin.content.noTagsInCategory') }}
        </span>
      </div>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.tag-panel--drop-active {
  outline: 2px dashed rgb(var(--v-theme-primary));
  outline-offset: -2px;
}

.cursor-grab {
  cursor: grab;
}
</style>
