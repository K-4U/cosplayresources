<script lang="ts" setup>
import {onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {registerAppBarSearchField, searchLocation} from '@/composables/useSiteSearch'
import {limitsFor} from '@/utils/search'
import {useAuth} from '@/modules/users/composables/useAuth'

/**
 * The search of the app bar (left out on the search page itself, which has its own field). Wide desktop: a field (Enter opens the results page). Narrower, where the bar has no room
 * for a field: a magnifier button that opens the search page, which has its own big field. Never searches while typing:
 * every search counts against a per-minute limit, so only an explicit Enter or click does.
 */
defineProps<{
  /** Show the field (wide desktop); otherwise just the button. */
  field: boolean
}>()

const {t} = useI18n()
const router = useRouter()
const {user} = useAuth()

const input = ref<{focus?: () => void} | null>(null)
const text = ref('')

onMounted(() => registerAppBarSearchField(input.value))
onBeforeUnmount(() => registerAppBarSearchField(null))
watch(input, (field) => registerAppBarSearchField(field))

function submit() {
  const query = text.value.trim()
  // Too short to be sent: still open the page, which says how many characters it needs.
  void router.push(searchLocation(query.length >= 1 ? query : ''))
}
</script>

<template>
  <form v-if="field" class="mr-4 w-56" role="search" @submit.prevent="submit">
    <v-text-field
        ref="input"
        v-model="text"
        :aria-label="t('search.fieldLabel')"
        :maxlength="limitsFor(!!user).maxChars"
        :placeholder="t('search.placeholder')"
        density="compact"
        hide-details
        prepend-inner-icon="mdi:magnify"
        type="search"
        variant="outlined"
    />
  </form>
  <v-btn
      v-else
      :aria-label="t('search.open')"
      class="mr-1"
      density="comfortable"
      icon="mdi:magnify"
      to="/search"
      variant="text"
  />
</template>
