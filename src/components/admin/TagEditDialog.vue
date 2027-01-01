<script lang="ts" setup>
import {computed, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'
import {tagNameProblem, type TagRuleCategory, type TagRuleTag} from '@/utils/tagRules'

export interface TagFormValues {
  name: string
  categoryId: string | null
}

const props = defineProps<{
  /** The tag to edit; null adds a new one. */
  tag: TagRuleTag | null
  /** Where a new tag goes unless another category is picked. */
  categoryId: string | null
  tags: TagRuleTag[]
  categories: TagRuleCategory[]
  /** Tip tags: always in a category. */
  categoryRequired: boolean
  /** Store tags: a name exists once over all categories. */
  uniqueNames: boolean
  saving: boolean
}>()
const emit = defineEmits<{
  save: [values: TagFormValues]
  /** The edited tag got the name of another tag in that category: the two can become one. */
  clash: [other: TagRuleTag]
}>()
const open = defineModel<boolean>({default: false})

const {t} = useI18n()
const name = ref('')
const category = ref<string | null>(null)
const submitted = ref(false)

watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = props.tag?.name ?? ''
  category.value = props.tag ? props.tag.categoryId ?? null : props.categoryId
  submitted.value = false
})

const categoryItems = computed(() => [
  ...(props.categoryRequired ? [] : [{title: t('admin.content.uncategorized'), value: null}]),
  ...props.categories.map(({id, name: title}) => ({title, value: id})),
])
const problem = computed(() => tagNameProblem({id: props.tag?.id, name: name.value, categoryId: category.value}, props.tags, props.categories, {uniqueNames: props.uniqueNames}))
const nameError = computed(() => {
  if (!submitted.value) return ''
  if (!name.value.trim()) return t('admin.content.rules.nameRequired')
  if (problem.value?.kind === 'category') return t('admin.content.rules.sameAsCategory')
  if (!problem.value) return ''
  return t(props.uniqueNames ? 'admin.content.rules.duplicateAnywhere' : 'admin.content.rules.duplicate', {name: problem.value.tag.name})
})
const categoryError = computed(() => submitted.value && props.categoryRequired && !category.value ? t('admin.content.rules.categoryRequired') : '')

function save() {
  submitted.value = true
  if (categoryError.value) return
  if (props.tag && problem.value?.kind === 'duplicate') return emit('clash', problem.value.tag)
  if (nameError.value) return
  emit('save', {name: name.value.trim(), categoryId: category.value})
}
</script>

<template>
  <v-dialog v-model="open" :aria-label="tag ? t('admin.content.edit.tag') : t('admin.content.add.tag.label')" max-width="480">
    <v-card>
      <v-card-title class="p-4">{{ tag ? t('admin.content.edit.tag') : t('admin.content.add.tag.label') }}</v-card-title>
      <v-card-text class="flex flex-col gap-4">
        <v-text-field
            v-model="name"
            :error-messages="nameError"
            :label="t('admin.content.new.tag')"
            autofocus
            density="compact"
            hide-details="auto"
            variant="outlined"
            @keyup.enter="save"
        />
        <BottomSheetSelect
            v-model="category"
            :error-messages="categoryError"
            :items="categoryItems"
            :label="t('admin.content.category.label')"
            density="compact"
            hide-details="auto"
            item-title="title"
            item-value="value"
            variant="outlined"
        />
      </v-card-text>
      <v-card-actions class="p-4 pt-0">
        <v-spacer/>
        <v-btn prepend-icon="mdi:close" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn :loading="saving" color="primary" prepend-icon="mdi:content-save-outline" @click="save">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
