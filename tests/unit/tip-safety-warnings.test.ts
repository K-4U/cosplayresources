import {describe, expect, it} from 'vitest'
import {createSSRApp, defineComponent, h} from 'vue'
import {renderToString} from 'vue/server-renderer'
import {createI18n} from 'vue-i18n'
import en from '@/locales/en.json'
import SafetyWarningsDisplay from '@/modules/tips/components/SafetyWarningsDisplay.vue'
import SafetyWarningsInput from '@/modules/tips/components/SafetyWarningsInput.vue'
import {useTipFilters} from '@/modules/tips/composables/useTipFilters'
import {isEmptyOtherWarning} from '@/modules/tips/utils/tipFormSchema'

function appFor(component: ReturnType<typeof defineComponent>) {
  const app = createSSRApp(component)
  app.use(createI18n({legacy: false, locale: 'en', messages: {en}}))
  app.component('v-icon', defineComponent({setup: (_, {slots}) => () => h('i', slots.default?.())}))
  app.component('v-chip', defineComponent({setup: (_, {slots}) => () => h('span', slots.default?.())}))
  app.component('v-switch', defineComponent({setup: () => () => h('input')}))
  return app
}

describe('tip safety warnings', () => {
  it('uses the same translated preset labels and icons in input and filter', async () => {
    let options: {value: string; label: string; icon?: string}[] = []
    const wrapper = defineComponent({
      setup() {
        const filters = useTipFilters()
        const facet = filters.facets.value.find(item => item.id === 'safetyWarnings')
        if (facet?.type === 'checkbox-group') options = facet.options
        return () => h(SafetyWarningsInput, {modelValue: []})
      },
    })
    const html = await renderToString(appFor(wrapper))
    expect(options).toHaveLength(6)
    for (const option of options) {
      expect(html).toContain(option.label)
      expect(html).toContain(option.icon)
    }
  })

  it('displays presets, unknown text and trimmed custom warnings, omitting blank other values', async () => {
    const wrapper = defineComponent({
      render: () => h(SafetyWarningsDisplay, {
        warnings: ['respirator_required', 'unknown warning', 'other:  gloves  ', 'other:  '],
      }),
    })
    const html = await renderToString(appFor(wrapper))
    expect(html).toContain('⚠️ Respirator required')
    expect(html).toContain('⚠️ unknown warning')
    expect(html).toContain('⚠️ gloves')
    expect(html.match(/⚠️/g)).toHaveLength(3)
    expect(isEmptyOtherWarning('other:  ')).toBe(true)
    expect(isEmptyOtherWarning('other: gloves')).toBe(false)
    expect(isEmptyOtherWarning('unknown warning')).toBe(false)
  })
})
