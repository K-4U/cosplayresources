import {computed} from 'vue'
import {useI18n} from 'vue-i18n'

/**
 * The md-editor-v3 language key for the app locale (`nl-NL` is defined in `plugins/mdEditorLocales.ts`). Pass it as
 * `language` to every `MdPreview` and `MdEditor`, or their own labels (code copy button, toolbar) fall back to
 * md-editor's default, Chinese.
 */
export function useMarkdownLanguage() {
  const {locale} = useI18n()

  return computed(() => (locale.value === 'nl' ? 'nl-NL' : 'en-US'))
}
