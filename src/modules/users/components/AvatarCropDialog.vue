<script lang="ts" setup>
import {onBeforeUnmount, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {CircleStencil, Cropper, type CropperResult} from 'vue-advanced-cropper'
import 'vue-advanced-cropper/dist/style.css'
import {useToastStore} from '@/stores/toast'

const MAX_PHOTO_BYTES = 25 * 1024 * 1024
const AVATAR_SIZE = 512
/** Fills transparent parts of the photo, in the saved file and (`bg-white!`) in the dialog, where the cropper defaults to black. */
const AVATAR_BACKGROUND = '#fff'

/** The photo being cropped; the dialog is open while it is set. */
const photo = defineModel<File | null>({default: null})
const emit = defineEmits<{ crop: [avatar: File] }>()

const {t} = useI18n()
const toast = useToastStore()
const cropper = ref<{ getResult: () => CropperResult; zoom: (factor: number) => void } | null>(null)
const src = ref('')
/** The cropper has no result to save until it has loaded the photo. */
const ready = ref(false)

function revoke() {
  if (src.value) URL.revokeObjectURL(src.value)
  src.value = ''
}

watch(photo, (next) => {
  revoke()
  ready.value = false
  if (!next) return
  if (next.size > MAX_PHOTO_BYTES) {
    toast.error(t('profile.avatar.tooLarge'))
    photo.value = null
    return
  }
  src.value = URL.createObjectURL(next)
})

onBeforeUnmount(revoke)

/** WebP where the browser can encode it; `toBlob` falls back to PNG on its own. */
function save() {
  cropper.value?.getResult().canvas?.toBlob((blob) => {
    if (!blob) {
      toast.error(t('profile.avatar.failed'))
      return
    }
    emit('crop', new File([blob], `avatar.${blob.type === 'image/webp' ? 'webp' : 'png'}`, {type: blob.type}))
    photo.value = null
  }, 'image/webp', 0.9)
}
</script>

<template>
  <v-dialog :model-value="!!photo" content-class="outline-none!" max-width="420" @update:model-value="photo = null">
    <v-card class="p-6">
      <h2 class="m-0 mb-4 text-xl font-bold">{{ t('profile.crop.avatar.title') }}</h2>

      <Cropper
          ref="cropper"
          :canvas="{maxWidth: AVATAR_SIZE, maxHeight: AVATAR_SIZE, fillColor: AVATAR_BACKGROUND}"
          :src="src"
          :stencil-component="CircleStencil"
          :stencil-props="{aspectRatio: 1, movable: false, resizable: false, handlers: {}, lines: {}, previewClass: 'bg-white!'}"
          :stencil-size="{width: 280, height: 280}"
          background-class="bg-white!"
          class="h-80 w-full"
          image-restriction="stencil"
          @error="photo = null"
          @ready="ready = true"
      />

      <div class="mt-3 flex justify-center gap-2">
        <v-btn :aria-label="t('profile.crop.zoom.out')" icon="mdi:magnify-minus-outline" size="small" @click="cropper?.zoom(0.8)"/>
        <v-btn :aria-label="t('profile.crop.zoom.in')" icon="mdi:magnify-plus-outline" size="small" @click="cropper?.zoom(1.25)"/>
      </div>
      <p class="m-0 mt-3 text-center text-xs text-medium-emphasis">{{ t('profile.crop.avatar.hint') }}</p>

      <div class="mt-4 flex gap-3">
        <v-btn prepend-icon="mdi:close" @click="photo = null">{{ t('common.cancel') }}</v-btn>
        <v-spacer/>
        <v-btn :disabled="!ready" color="primary" prepend-icon="mdi:check" @click="save">{{ t('common.save') }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
