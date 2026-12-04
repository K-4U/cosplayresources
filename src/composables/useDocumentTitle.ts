import {watchEffect} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute} from 'vue-router'
import {PAGE_TITLE_KEYS} from '@/router/pageTitles'
import {documentTitle} from '@/utils/documentTitle'
import {pageTitleOverride} from './usePageTitle'

/** Keeps `document.title` in step with the page and the language. Call once, from the app shell. */
export function useDocumentTitle() {
  const route = useRoute()
  const {t, locale} = useI18n()

  watchEffect(() => {
    // Read so a language switch re-runs this.
    void locale.value
    const key = PAGE_TITLE_KEYS[route.name as keyof typeof PAGE_TITLE_KEYS] ?? null
    document.title = documentTitle(pageTitleOverride() ?? (key ? t(key) : null), t('common.appTitle'))
  })
}
