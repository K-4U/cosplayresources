<script lang="ts" setup>
/**
 * One link of the footer: a page of the app (`to`), a mail address or other plain link (`href`), or a site that opens in
 * a new tab (`href` + `external`, with a spoken note and an icon). 44px tall so it is easy to hit on a phone.
 */
import {useI18n} from 'vue-i18n'

defineProps<{
  label: string
  to?: string
  href?: string
  external?: boolean
}>()

const {t} = useI18n()

const linkClass = 'inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-high-emphasis no-underline underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
</script>

<template>
  <router-link v-if="to" :class="linkClass" :to="to">{{ label }}</router-link>
  <a
      v-else
      :class="linkClass"
      :href="href"
      :rel="external ? 'noopener noreferrer' : undefined"
      :target="external ? '_blank' : undefined"
  >
    {{ label }}
    <template v-if="external">
      <v-icon aria-hidden="true" size="14">mdi:open-in-new</v-icon>
      <span class="sr-only">{{ t('footer.opensInNewTab') }}</span>
    </template>
  </a>
</template>
