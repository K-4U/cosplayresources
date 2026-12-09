<script setup lang="ts">
definePage({meta: {titleKey: 'pageTitles.preferencesPassword', requiresAuth: true}})

import {computed, nextTick, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import SectionCard from '@/components/layout/SectionCard.vue'
import ChangeOrSetPasswordForm from '@/modules/users/components/preferences/ChangeOrSetPasswordForm.vue'
import {useChangePassword} from '@/modules/users/composables/useChangePassword'
import {usePageActions} from '@/composables/usePageActions'

const {t} = useI18n()
const router = useRouter()
const {
  mode,
  authLoading,
  currentPassword,
  password,
  confirmPassword,
  errors,
  loading,
  error,
  submit,
} = useChangePassword()

const pageHeading = ref<HTMLElement | null>(null)

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('preferences.breadcrumb'), to: '/preferences'},
  {title: t('preferences.password.breadcrumb'), disabled: true},
])
const cardTitle = computed(() => t(
    mode.value === 'change'
        ? 'preferences.password.title.change'
        : 'preferences.password.title.set',
))

async function handleSubmit() {
  const didSubmit = await submit()
  if (didSubmit) await router.push('/preferences')
}

// Ctrl/Cmd+S sets the password, like the button (and leaves for the preferences, like it).
usePageActions(() => [
  {
    id: 'password.save',
    labelKey: () => (mode.value === 'change' ? 'preferences.password.title.change' : 'preferences.password.title.set'),
    icon: 'mdi:content-save',
    key: 'mod+s',
    claimKeyWhenDisabled: true,
    permitted: () => !authLoading.value,
    enabled: () => !loading.value,
    disabledReasonKey: 'actions.reasons.busy',
    run: handleSubmit,
  },
  {id: 'password.back', labelKey: 'common.cancel', icon: 'mdi:close', run: () => router.push('/preferences')},
])

function focusHeading() {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      pageHeading.value?.focus()
    })
  })
}

onMounted(() => {
  if (!authLoading.value) focusHeading()
})

const stopLoadingWatch = watch(authLoading, isLoading => {
  if (isLoading) return
  nextTick().then(() => focusHeading())
  stopLoadingWatch()
})
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <v-row justify="center">
      <v-col cols="12">
        <h1
            ref="pageHeading"
            class="text-[28px] leading-9 font-heading font-black mb-6"
            tabindex="-1"
        >
          {{ t('preferences.password.breadcrumb') }}
        </h1>

        <SectionCard :title="cardTitle" icon="mdi:lock-outline">
          <div
              v-if="authLoading"
              aria-live="polite"
              class="flex items-center gap-3 text-sm text-medium-emphasis"
          >
            <v-progress-circular color="primary" indeterminate size="20"/>
            <span>{{ t('preferences.password.loading') }}</span>
          </div>

          <ChangeOrSetPasswordForm
              v-else
              v-model:confirm-password="confirmPassword"
              v-model:current-password="currentPassword"
              v-model:password="password"
              :error="error"
              :errors="errors"
              :loading="loading"
              :mode="mode"
              @submit="handleSubmit"
          />
        </SectionCard>
      </v-col>
    </v-row>
  </v-container>
</template>
