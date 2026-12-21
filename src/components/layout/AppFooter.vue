<script lang="ts" setup>
/**
 * The site footer: chrome, like the app bar (raised kraft strip, dashed seam on top), never a second navigation. Three
 * groups (contribute, find us, small print) and a settings row (Privacy settings). Pages that hide the app
 * chrome (login, signup, ...) get the slim variant: one line, Privacy and Terms, opening in a new tab so a half-filled
 * form is never lost.
 */
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {BUG_REPORT_URL, CONTACT_EMAIL, FEATURE_REQUEST_URL, INSTAGRAM_URL} from '@/config/legal'
import {usePrivacySettings} from '@/composables/usePrivacySettings'
import {isModuleEnabled} from '@/modules'
import {bugReportFailed} from '@/plugins/sentryReachability'
import FooterLink from './FooterLink.vue'
import FooterLinkGroup from './FooterLinkGroup.vue'

defineProps<{
  /** Only the legal line (auth pages). */
  slim?: boolean
}>()

const {t} = useI18n()
const privacySettings = usePrivacySettings()

const appTitleParts = computed(() => {
  const [primary, ...rest] = t('common.appTitle').split(' ')
  return {primary, rest: rest.join(' ')}
})

const contactHref = `mailto:${CONTACT_EMAIL}`
const year = new Date().getFullYear()

const seamClass = 'relative z-1 border-t-2 border-dashed border-line-strong bg-surface'
</script>

<template>
  <footer v-if="slim" :class="seamClass">
    <nav :aria-label="t('footer.legalNav')" class="app-bar-content py-3">
      <ul class="m-0 flex list-none flex-wrap items-center justify-center gap-x-6 p-0">
        <li>
          <FooterLink :label="t('footer.privacy.label')" external href="/privacy"/>
        </li>
        <li>
          <FooterLink :label="t('footer.terms')" external href="/terms"/>
        </li>
      </ul>
    </nav>
  </footer>

  <footer v-else :class="[seamClass, 'mt-12 max-sm:pb-24']">
    <div class="app-bar-content py-8">
      <div class="grid gap-x-8 gap-y-6 sm:grid-cols-3 lg:grid-cols-[1.2fr_repeat(3,1fr)]">
        <div class="font-heading text-[22px] leading-7 font-black sm:col-span-3 lg:col-span-1">
          <span class="text-primary">{{ appTitleParts.primary }}</span> {{ appTitleParts.rest }}
        </div>

        <FooterLinkGroup :heading="t('footer.contribute.label')">
          <li v-if="isModuleEnabled('Store')">
            <FooterLink :label="t('footer.addStore')" to="/stores/add"/>
          </li>
          <li v-if="isModuleEnabled('Tip')">
            <FooterLink :label="t('footer.writeTip')" to="/tips/add"/>
          </li>
          <!-- Only when Sentry's own "Report a bug" button could not send. -->
          <li v-if="bugReportFailed">
            <FooterLink :href="BUG_REPORT_URL" :label="t('footer.reportBug')" external/>
          </li>
          <li>
            <FooterLink :href="FEATURE_REQUEST_URL" :label="t('footer.requestFeature')" external/>
          </li>
        </FooterLinkGroup>

        <FooterLinkGroup :heading="t('footer.find.us.label')">
          <li>
            <FooterLink :href="contactHref" :label="t('footer.contact')"/>
          </li>
          <li>
            <FooterLink :href="INSTAGRAM_URL" :label="t('footer.instagram')" external/>
          </li>
        </FooterLinkGroup>

        <FooterLinkGroup :heading="t('footer.smallPrint')">
          <li>
            <FooterLink :label="t('footer.privacy.label')" to="/privacy"/>
          </li>
          <li>
            <FooterLink :label="t('footer.terms')" to="/terms"/>
          </li>
          <li>
            <FooterLink :label="t('footer.cookies')" to="/cookies"/>
          </li>
          <li>
            <FooterLink :label="t('footer.about')" to="/about"/>
          </li>
        </FooterLinkGroup>
      </div>

      <div class="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-dashed border-line-strong/35 pt-4">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <v-btn
              aria-haspopup="dialog"
              prepend-icon="mdi:shield-check-outline"
              variant="text"
              @click="privacySettings.open()"
          >{{ t('footer.privacy.settings') }}
          </v-btn>
        </div>
        <p class="m-0 text-xs text-medium-emphasis">{{ t('footer.copyright', {year}) }}</p>
      </div>
    </div>
  </footer>
</template>
