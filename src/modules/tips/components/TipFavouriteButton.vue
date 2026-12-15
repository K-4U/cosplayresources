<script lang="ts" setup>
import {onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'
import {captureHandledError, trackEvent} from '@/plugins/sentry'

const props = defineProps<{ tipId: string; compact?: boolean }>()

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const {user} = useAuth()

const isFavourited = ref(false)
const favouriteId = ref<string | null>(null)
const loading = ref(false)
const submitting = ref(false)

/** The user's own favourite of this tip, read through the owner index (every page, since the filter applies after the page limit). */
async function findFavourite(owner: string): Promise<{id: string} | null> {
  let nextToken: string | null | undefined
  do {
    const {data, nextToken: next} = await client.models.TipFavourite.listTipFavouriteByOwner(
      {owner},
      {filter: {tipId: {eq: props.tipId}}, nextToken},
    )
    if (data?.length) return data[0]!
    nextToken = next
  } while (nextToken)
  return null
}

async function loadFavourite() {
  if (!user.value?.userId) {
    isFavourited.value = false
    favouriteId.value = null
    return
  }
  loading.value = true
  try {
    const existing = await findFavourite(user.value.userId)
    favouriteId.value = existing?.id ?? null
    isFavourited.value = !!existing
  } catch (err) {
    captureHandledError(err, {context: 'TipFavouriteButton.load'})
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
      await (client.models.TipFavourite as any).delete({id: favouriteId.value})
      favouriteId.value = null
      isFavourited.value = false
      trackEvent('favourite_toggled', {entity: 'Tip', added: false})
    } else {
      // Guard against duplicates if clicked quickly
      const check = await findFavourite(user.value.userId)
      if (check) {
        favouriteId.value = check.id
        isFavourited.value = true
        return
      }
      const {data} = await (client.models.TipFavourite as any).create(
          {tipId: props.tipId}
      )
      favouriteId.value = (data as any)?.id ?? null
      isFavourited.value = !!data
      trackEvent('favourite_toggled', {entity: 'Tip', added: !!data})
    }
  } catch (error: any) {
    captureHandledError(error, {context: 'TipFavouriteButton.toggle'})
    console.error(error)
    toast.error(error?.message ?? t('common.error'))
  } finally {
    submitting.value = false
  }
}

watch([() => props.tipId, () => user.value?.userId], loadFavourite)
onMounted(loadFavourite)

// The detail page's `F` action flips the favourite through here (so it behaves like a click) and words itself by it.
defineExpose({toggle: toggleFavourite, isFavourited})
</script>

<template>
  <!-- Compact: icon-only, for embedding in card headers -->
  <v-btn variant="text"
      v-if="props.compact"
      aria-keyshortcuts="F"
      :aria-label="isFavourited ? t('tips.unfavourite') : t('tips.favourite')"
      :aria-pressed="isFavourited"
      :color="isFavourited ? 'error' : undefined"
      :disabled="!user"
      :loading="loading || submitting"
      icon
      size="small"
      @click="toggleFavourite"
  >
    <v-icon>{{ isFavourited ? 'mdi:heart' : 'mdi:heart-outline' }}</v-icon>
  </v-btn>

  <!-- Full: labelled button for the bottom actions row -->
  <v-btn
      v-else
      :color="isFavourited ? 'error' : undefined"
      :disabled="!user"
      :loading="loading || submitting"
      class="grow"
      @click="toggleFavourite"
  >
    <template #prepend>
      <v-icon>{{ isFavourited ? 'mdi:heart' : 'mdi:heart-outline' }}</v-icon>
    </template>
    {{ isFavourited ? t('tips.unfavourite') : t('tips.favourite') }}
  </v-btn>
</template>
