<script lang="ts" setup>
import {computed, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {categoryNameTaken, type TagRuleCategory, type TagRuleTag} from '@/utils/tagRules'
import TagColorField from './TagColorField.vue'

export interface CategoryFormValues {
  name: string
  /** The colour of every tag in the category. */
  color: string
}

const props = defineProps<{
  /** The category to edit; null adds a new one. */
  category: (TagRuleCategory & { color?: string | null }) | null
  tags: TagRuleTag[]
  saving: boolean
}>()
const emit = defineEmits<{ save: [values: CategoryFormValues] }>()
const open = defineModel<boolean>({default: false})

const {t} = useI18n()
const name = ref('')
const color = ref('')
const submitted = ref(false)

watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = props.category?.name ?? ''
  color.value = props.category?.color ?? ''
  submitted.value = false
})

const nameError = computed(() => {
  if (!submitted.value) return ''
  if (!name.value.trim()) return t('admin.content.rules.nameRequired')
  return categoryNameTaken({id: props.category?.id, name: name.value}, props.tags) ? t('admin.content.rules.sameAsTag') : ''
})

function save() {
  submitted.value = true
  if (nameError.value) return
  emit('save', {name: name.value.trim(), color: color.value})
}
</script>

<template>
  <v-dialog v-model="open" :aria-label="category ? t('admin.content.edit.category') : t('admin.content.add.category.label')" max-width="440">
    <v-card>
      <v-card-title class="p-4">{{ category ? t('admin.content.edit.category') : t('admin.content.add.category.label') }}</v-card-title>
      <v-card-text class="flex flex-col gap-4">
        <v-text-field
            v-model="name"
            :error-messages="nameError"
            :label="t('admin.content.new.category')"
            autofocus
            density="compact"
            hide-details="auto"
            variant="outlined"
            @keyup.enter="save"
        />
        <TagColorField v-model="color" :label="t('admin.content.category.color')"/>
      </v-card-text>
      <v-card-actions class="p-4 pt-0">
        <v-spacer/>
        <v-btn prepend-icon="mdi:close" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn :loading="saving" color="primary" prepend-icon="mdi:content-save-outline" @click="save">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
