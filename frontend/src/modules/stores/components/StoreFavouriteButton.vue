<script lang="ts" setup>
import {onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

const props = defineProps<{ storeId: string; compact?: boolean }>()

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const {user} = useAuth()

const isFavourited = ref(false)
const favouriteId = ref<string | null>(null)
const loading = ref(false)
const submitting = ref(false)

async function loadFavourite() {
  if (!user.value?.userId) {
    isFavourited.value = false
    favouriteId.value = null
    return
  }
  loading.value = true
  try {
    const {data} = await (client.models.StoreFavourite as any).list({
      filter: {storeId: {eq: props.storeId}, owner: {eq: user.value.userId}},
      authMode: 'userPool',
    })
    const existing = (data ?? [])[0] ?? null
    favouriteId.value = existing?.id ?? null
    isFavourited.value = !!existing
  } catch (err) {
    captureHandledError(err, { context: 'StoreFavouriteButton.load' })
    isFavourited.value = false
    favouriteId.value = null
  } finally {
    loading.value = false
  }
}

async function toggleFavourite() {
  if (!user.value?.userId || submitting.value) return
  submitting.value = true
  try {
    if (favouriteId.value) {
      await (client.models.StoreFavourite as any).delete({id: favouriteId.value}, {authMode: 'userPool'})
      favouriteId.value = null
      isFavourited.value = false
    } else {
      const {data: check} = await (client.models.StoreFavourite as any).list({
        filter: {storeId: {eq: props.storeId}, owner: {eq: user.value.userId}},
        authMode: 'userPool',
      })
      if (check?.length) {
        favouriteId.value = check[0].id
        isFavourited.value = true
        return
      }
      const {data} = await (client.models.StoreFavourite as any).create(
          {storeId: props.storeId},
          {authMode: 'userPool'},
      )
      favouriteId.value = (data as any)?.id ?? null
      isFavourited.value = !!data
    }
  } catch (error: any) {
    captureHandledError(error, { context: 'StoreFavouriteButton.toggle' })
    console.error(error)
  } finally {
    submitting.value = false
  }
}

watch([() => props.storeId, () => user.value?.userId], loadFavourite)
onMounted(loadFavourite)
</script>

<template>
  <v-btn
      v-if="props.compact"
      :color="isFavourited ? 'error' : undefined"
      :disabled="!user"
      :loading="loading || submitting"
      :variant="isFavourited ? 'flat' : 'text'"
      icon
      size="small"
      @click="toggleFavourite"
  >
    <v-icon>{{ isFavourited ? 'mdi:heart' : 'mdi:heart-outline' }}</v-icon>
  </v-btn>

  <v-btn
      v-else
      :color="isFavourited ? 'error' : undefined"
      :disabled="!user"
      :loading="loading || submitting"
      :variant="isFavourited ? 'flat' : 'tonal'"
      class="flex-grow-1"
      @click="toggleFavourite"
  >
    <template #prepend>
      <v-icon>{{ isFavourited ? 'mdi:heart' : 'mdi:heart-outline' }}</v-icon>
    </template>
    {{ isFavourited ? t('stores.unfavourite') : t('stores.favourite') }}
  </v-btn>
</template>
