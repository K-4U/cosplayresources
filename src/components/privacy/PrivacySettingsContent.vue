<script lang="ts" setup>
/**
 * What the Privacy settings panel holds (the same on the desktop dialog and the phone sheet): what the site keeps on the
 * device, what is measured, and one switch per embed provider. Switches apply at once: no Save, and each change is
 * spoken through a polite live region.
 */
import {ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useEmbedConsent, useImageConsent} from '@/composables/usePrivacySettings'
import {EMBED_PROVIDERS, type EmbedProvider} from '@/utils/embedProviders'

const emit = defineEmits<{
  navigate: []
}>()

const {t} = useI18n()
const {isAllowed, setAllowed} = useEmbedConsent()
const imageConsent = useImageConsent()
const announcement = ref('')

function toggle(provider: EmbedProvider, on: boolean) {
  setAllowed(provider.id, on)
  announcement.value = t(on ? 'privacySettings.always.load.on' : 'privacySettings.always.load.off', {provider: provider.name})
}

function removeImageHost(host: string) {
  imageConsent.setAllowed(host, false)
  announcement.value = t('privacySettings.images.off', {host})
}
</script>

<template>
  <div class="flex flex-col gap-6 p-4">
    <p class="m-0 text-sm text-medium-emphasis">{{ t('privacySettings.intro') }}</p>

    <section>
      <h3 class="m-0 mb-2 font-heading text-base font-bold">{{ t('privacySettings.stored.title') }}</h3>
      <ul class="m-0 flex list-disc flex-col gap-1 pl-5 text-sm text-medium-emphasis">
        <li>{{ t('privacySettings.stored.session') }}</li>
        <li>{{ t('privacySettings.stored.preferences') }}</li>
        <li>{{ t('privacySettings.stored.embeds') }}</li>
      </ul>
    </section>

    <section>
      <h3 class="m-0 mb-2 font-heading text-base font-bold">{{ t('privacySettings.measured.title') }}</h3>
      <p class="m-0 text-sm text-medium-emphasis">{{ t('privacySettings.measured.label') }}</p>
    </section>

    <section>
      <h3 class="m-0 mb-2 font-heading text-base font-bold">{{ t('privacySettings.embeds.title') }}</h3>
      <p class="m-0 mb-3 text-sm text-medium-emphasis">{{ t('privacySettings.embeds.intro') }}</p>
      <ul class="m-0 flex list-none flex-col gap-1 p-0">
        <li
            v-for="provider in EMBED_PROVIDERS"
            :key="provider.id"
            class="flex flex-col rounded-lg border border-line bg-background/40 px-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
        >
          <v-switch
              :label="t('privacySettings.always.load.label', {provider: provider.name})"
              :model-value="isAllowed(provider.id)"
              class="min-h-11 sm:flex-1"
              color="primary"
              density="compact"
              hide-details
              @update:model-value="toggle(provider, $event === true)"
          />
          <a
              :href="provider.privacyUrl"
              class="inline-flex min-h-11 items-center text-xs font-medium text-primary underline underline-offset-4"
              rel="noopener noreferrer"
              target="_blank"
          >{{ t('privacySettings.providerPrivacy', {provider: provider.name}) }}
            <span class="sr-only">{{ t('footer.opensInNewTab') }}</span>
          </a>
        </li>
      </ul>
      <div aria-live="polite" class="sr-only" role="status">{{ announcement }}</div>
    </section>

    <section>
      <h3 class="m-0 mb-2 font-heading text-base font-bold">{{ t('privacySettings.images.title') }}</h3>
      <p class="m-0 mb-3 text-sm text-medium-emphasis">{{ t('privacySettings.images.intro') }}</p>
      <p v-if="!imageConsent.allowed.value.length" class="m-0 text-sm text-medium-emphasis">{{ t('privacySettings.images.empty') }}</p>
      <ul v-else class="m-0 flex list-none flex-col gap-1 p-0">
        <li
            v-for="host in imageConsent.allowed.value"
            :key="host"
            class="flex items-center justify-between gap-3 rounded-lg border border-line bg-background/40 px-3 py-1"
        >
          <span class="min-w-0 break-all text-sm">{{ host }}</span>
          <v-btn :aria-label="t('privacySettings.images.remove', {host})" size="small" variant="text" @click="removeImageHost(host)">{{ t('privacySettings.images.removeLabel') }}</v-btn>
        </li>
      </ul>
    </section>

    <nav :aria-label="t('privacySettings.moreInfo')" class="flex flex-wrap gap-x-6 border-t border-dashed border-line-strong pt-3">
      <router-link
          class="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
          to="/cookies"
          @click="emit('navigate')"
      >{{ t('privacySettings.cookiesPage') }}
      </router-link>
      <router-link
          class="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
          to="/privacy"
          @click="emit('navigate')"
      >{{ t('privacySettings.privacyPage') }}
      </router-link>
    </nav>
  </div>
</template>
