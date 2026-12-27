<script lang="ts" setup>
// @level L1-Feature
import {nextTick, onMounted, ref, useTemplateRef, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import WashiTape from '@/components/ui/WashiTape.vue'
import {INSTAGRAM_URL} from '@/config/legal'
import {useInvite} from '@/modules/users/composables/useInvite'

/** Asks a new person for their invite during the closed beta. Gone from the page as soon as the code is accepted. */
const props = defineProps<{
  /** A code that arrived with the link: filled in, so a refused one can be corrected. */
  initialCode?: string
  /** Set when the person came back from a social sign-in: explains why they are asked, and replaces the browse links. */
  providerName?: string
}>()

const {t} = useI18n()
const {problem, checking, submitInvite} = useInvite()
const code = ref(props.initialCode ?? '')
const field = useTemplateRef<{focus: () => void}>('field')

async function submit() {
  if (checking.value) return
  if (!await submitInvite(code.value)) await focusField()
}

async function focusField() {
  await nextTick()
  field.value?.focus()
}

watch(code, () => { problem.value = null })
onMounted(focusField)
</script>

<template>
  <section aria-labelledby="invite-title" class="relative">
    <WashiTape seed="invite-gate"/>
    <v-card class="p-6 md:p-8">
      <h1 id="invite-title" class="mt-0 mb-2 text-2xl font-heading font-bold">{{ t('auth.invite.title') }}</h1>
      <p class="mt-0 mb-6 max-w-[60ch] text-medium-emphasis">
        {{ providerName ? t('auth.invite.socialText', {provider: providerName}) : t('auth.invite.text') }}
      </p>

      <v-form @submit.prevent="submit">
        <v-text-field
            ref="field"
            v-model="code"
            :error-messages="problem ? t(`auth.invite.problem.${problem}`) : undefined"
            :hint="t('auth.invite.hint')"
            :label="t('auth.invite.label')"
            autocapitalize="characters"
            autocomplete="off"
            class="mb-4"
            persistent-hint
            prepend-inner-icon="mdi:ticket-confirmation-outline"
            spellcheck="false"
            variant="outlined"
        />
        <v-btn :loading="checking" append-icon="mdi:arrow-right" block color="primary" type="submit">
          {{ t('auth.invite.submit') }}
        </v-btn>
      </v-form>

      <div class="mt-6 border-t-2 border-dashed border-line pt-6">
        <h2 class="mt-0 mb-3 text-lg font-heading font-bold">{{ t('auth.invite.none.title') }}</h2>
        <div class="flex flex-wrap gap-3">
          <slot name="without-invite">
            <v-btn prepend-icon="mdi:storefront-outline" size="small" to="/stores">{{ t('auth.invite.none.stores') }}</v-btn>
            <v-btn prepend-icon="mdi:lightbulb-outline" size="small" to="/tips">{{ t('auth.invite.none.tips') }}</v-btn>
          </slot>
        </div>
        <p class="mt-4 mb-0 text-sm text-medium-emphasis">
          {{ t('auth.invite.none.news') }}
          <a :aria-label="t('auth.invite.none.instagramLabel')" :href="INSTAGRAM_URL" class="font-bold text-primary" rel="noopener noreferrer" target="_blank">Instagram</a>
        </p>
      </div>
    </v-card>
  </section>
</template>
