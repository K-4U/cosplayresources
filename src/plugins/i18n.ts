import {createI18n} from 'vue-i18n'
import {en as vuetifyEn, nl as vuetifyNl} from 'vuetify/locale'
import en from '../locales/en.json'
import nl from '../locales/nl.json'

export default createI18n({
  legacy: false,
    locale: 'en',
    fallbackLocale: 'en',
  messages: {
      // Vuetify reads its own labels ("Clear", "Close", ...) from `$vuetify` through its vue-i18n adapter.
      en: {...en, $vuetify: vuetifyEn},
      nl: {...nl, $vuetify: vuetifyNl},
  },
})
