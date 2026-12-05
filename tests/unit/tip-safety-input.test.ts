// @vitest-environment jsdom
import {describe, expect, it} from 'vitest'
import {createApp, defineComponent, h, nextTick, ref} from 'vue'
import {createI18n} from 'vue-i18n'
import en from '@/locales/en.json'
import SafetyWarningsInput from '@/modules/tips/components/SafetyWarningsInput.vue'

describe('safety warning input', () => {
  it('preserves unknown and custom warnings when toggling a preset', async () => {
    const warnings = ref(['unknown warning', 'other: gloves'])
    const app = createApp({
      render: () => h(SafetyWarningsInput, {
        modelValue: warnings.value,
        'onUpdate:modelValue': (value: string[]) => { warnings.value = value },
      }),
    })
    app.use(createI18n({legacy: false, locale: 'en', messages: {en}}))
    app.component('v-icon', defineComponent({setup: (_, {slots}) => () => h('i', slots.default?.())}))
    app.component('v-switch', defineComponent({
      props: {modelValue: Boolean},
      emits: ['update:modelValue'],
      setup: (props, {emit, attrs}) => () => h('button', {
        ...attrs, onClick: () => emit('update:modelValue', !props.modelValue),
      }),
    }))
    app.component('v-text-field', defineComponent({setup: () => () => h('input')}))
    const root = document.createElement('div')
    app.mount(root)
    root.querySelector<HTMLButtonElement>('button[aria-label="Respirator required"]')!.click()
    await nextTick()
    expect(warnings.value).toEqual(['unknown warning', 'respirator_required', 'other: gloves'])
    root.querySelector<HTMLButtonElement>('button[aria-label="Respirator required"]')!.click()
    await nextTick()
    expect(warnings.value).toEqual(['unknown warning', 'other: gloves'])
    app.unmount()
  })
})
