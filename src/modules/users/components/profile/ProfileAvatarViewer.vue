<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {getAssetUrl} from '@/utils/assetUrl'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'

const props = defineProps<{
  profile: Schema['Profile']['type']
}>()

const {t} = useI18n()
const open = ref(false)
const src = computed(() => getAssetUrl(props.profile.profilePic))
const name = computed(() => props.profile.nickname || props.profile.username || '')
</script>

<template>
  <!-- Without a picture there is nothing larger to show, so the initials avatar is not a button. -->
  <UserAvatar v-if="!src" :user-id="profile.userId" size="96"/>
  <template v-else>
    <button :aria-label="t('publicProfile.enlargeAvatar')" class="cursor-zoom-in rounded-full" type="button" @click="open = true">
      <UserAvatar :user-id="profile.userId" size="96"/>
    </button>

    <v-dialog v-model="open" max-width="560">
      <v-card class="relative overflow-hidden">
        <v-img :alt="t('common.user.avatar.for', {name})" :src="src" aspect-ratio="1" cover/>
        <v-btn :aria-label="t('common.close.label')" class="absolute top-2 right-2" icon="mdi:close" size="small" @click="open = false"/>
      </v-card>
    </v-dialog>
  </template>
</template>
