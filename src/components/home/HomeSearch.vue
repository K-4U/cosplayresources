<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useAuth} from '@/modules/users/composables/useAuth'
import {limitsFor, searchQueryOf} from '@/utils/search'

/** Search field that hands its words to the search page. */
const {t} = useI18n()
const router = useRouter()
const {user} = useAuth()

const text = ref('')
const limits = computed(() => limitsFor(!!user.value))

function submit() {
  const q = text.value.trim()
  void router.push(q ? {path: '/search', query: searchQueryOf({q})} : '/search')
}
</script>

<template>
  <form class="flex w-full max-w-xl items-stretch gap-2" role="search" @submit.prevent="submit">
    <v-text-field
        v-model="text"
        :aria-label="t('search.fieldLabel')"
        :maxlength="limits.maxChars"
        :placeholder="t('home.searchPlaceholder')"
        autocomplete="off"
        class="[&_input::placeholder]:opacity-70!"
        hide-details
        prepend-inner-icon="mdi:magnify"
        type="search"
        variant="outlined"
    />
    <v-btn class="h-auto!" type="submit">{{ t('search.submit') }}</v-btn>
  </form>
</template>
