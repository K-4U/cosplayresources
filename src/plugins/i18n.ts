import {createI18n} from 'vue-i18n'
import {en as vuetifyEn, nl as vuetifyNl} from 'vuetify/locale'
import en from '../locales/en.json'
import nl from '../locales/nl.json'
import legalEn from '../locales/legal.en.json'
import legalNl from '../locales/legal.nl.json'
import {DEFAULT_APP_LANGUAGE} from '../modules/users/settings'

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
