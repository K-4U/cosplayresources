<script setup lang="ts">
definePage({meta: {requiresAuth: true}})

import {computed, nextTick, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import SectionCard from '@/components/layout/SectionCard.vue'
import ChangeOrSetPasswordForm from '@/modules/users/components/preferences/ChangeOrSetPasswordForm.vue'
import {useChangePassword} from '@/modules/users/composables/useChangePassword'

const {t} = useI18n()
const router = useRouter()
const {
  mode,
  authLoading,
  currentPassword,
  newPassword,
  confirmNewPassword,
  canSubmit,
  loading,
  error,
  errorField,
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
        ? 'preferences.password.titleChange'
        : 'preferences.password.titleSet',
))

async function handleSubmit() {
  const didSubmit = await submit()
  if (didSubmit) await router.push('/preferences')
}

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
  <v-container fluid>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <v-row justify="center">
      <v-col cols="12" style="max-width: 960px">
        <h1
            ref="pageHeading"
            class="text-headline-medium font-weight-black mb-6"
            tabindex="-1"
        >
          {{ t('preferences.password.breadcrumb') }}
        </h1>

        <SectionCard :title="cardTitle" icon="mdi:lock-outline">
          <div
              v-if="authLoading"
              aria-live="polite"
              class="d-flex align-center ga-3 text-body-medium text-medium-emphasis"
          >
            <v-progress-circular color="primary" indeterminate size="20"/>
            <span>{{ t('preferences.password.loading') }}</span>
          </div>

          <ChangeOrSetPasswordForm
              v-else
              :can-submit="canSubmit"
              :confirm-new-password="confirmNewPassword"
              :current-password="currentPassword"
              :error="error"
              :error-field="errorField"
              :loading="loading"
              :mode="mode"
              :new-password="newPassword"
              @submit="handleSubmit"
              @update:confirmNewPassword="confirmNewPassword = $event"
              @update:currentPassword="currentPassword = $event"
              @update:newPassword="newPassword = $event"
          />
        </SectionCard>
      </v-col>
    </v-row>
  </v-container>
</template>
