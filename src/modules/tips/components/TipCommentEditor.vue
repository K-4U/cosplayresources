<script lang="ts" setup>
import {ref} from 'vue'
import CommentEditor from '@/modules/comments/components/CommentEditor.vue'
import CommentTypeSelector from './CommentTypeSelector.vue'

const props = defineProps<{ loading?: boolean }>()
const emit = defineEmits<{ submit: [content: string, commentType: string | null] }>()
const commentType = ref<string | null>(null)

function handleSubmit(content: string) {
  emit('submit', content, commentType.value)
  commentType.value = null
}
</script>

<template>
  <div>
    <CommentTypeSelector v-model="commentType" class="mb-3"/>
    <CommentEditor :loading="props.loading" @submit="handleSubmit"/>
  </div>
</template>
