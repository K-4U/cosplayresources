import {createI18n} from 'vue-i18n'
import {en as vuetifyEn, nl as vuetifyNl} from 'vuetify/locale'
import en from '../locales/en.json'
import nl from '../locales/nl.json'
import legalEn from '../locales/legal.en.json'
import legalNl from '../locales/legal.nl.json'

export type AppLanguage = 'en' | 'nl'

/** Dutch first: the app is made for Dutch cosplayers. A stored preference (or the browser language at sign-up) still wins. */
export const DEFAULT_APP_LANGUAGE: AppLanguage = 'nl'

/** Stored values are user-editable JSON; anything unexpected falls back to the default. */
export function normalizeLanguage(value: unknown): AppLanguage {
    return value === 'en' ? 'en' : DEFAULT_APP_LANGUAGE
}

export default createI18n({
  legacy: false,
    locale: DEFAULT_APP_LANGUAGE as string, // widened: the language switches at runtime (see App.vue)
    fallbackLocale: DEFAULT_APP_LANGUAGE as string,
  messages: {
      // Vuetify reads its own labels ("Clear", "Close", ...) from `$vuetify` through its vue-i18n adapter.
      en: {...en, legal: legalEn, $vuetify: vuetifyEn},
      nl: {...nl, legal: legalNl, $vuetify: vuetifyNl},
  },
})
