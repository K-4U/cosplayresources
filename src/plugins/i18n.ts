import {createI18n} from 'vue-i18n'
import en from '../locales/en.json'

export default createI18n({
  legacy: false,
  locale: 'en-GB',
  fallbackLocale: 'en-GB',
  messages: {
    'en-GB': en
  }
})
