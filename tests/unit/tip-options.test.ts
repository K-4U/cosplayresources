import {describe, expect, it} from 'vitest'
import {createSSRApp, defineComponent, h} from 'vue'
import {renderToString} from 'vue/server-renderer'
import {createI18n, useI18n} from 'vue-i18n'
import en from '@/locales/en.json'
import nl from '@/locales/nl.json'
import {useTipFilters} from '@/modules/tips/composables/useTipFilters'
import {useTipLabels} from '@/modules/tips/composables/useTipLabels'
import {budgetImpactEditorOptions, timeRequiredEditorOptions} from '@/modules/tips/utils/options'

describe('tip time and budget options', () => {
  it.each([
    ['en', 'Under 1 hour', 'Will save you money'],
    ['nl', 'Korter dan 1 uur', 'Bespaart je geld'],
  ])('keeps editor, filters and display labels in step in %s', async (locale, shortLabel, savesLabel) => {
    let result!: {
      time: ReturnType<typeof timeRequiredEditorOptions>
      budget: ReturnType<typeof budgetImpactEditorOptions>
      timeFacet: {value: string; label: string; icon?: string}[]
      budgetFacet: {value: string; label: string; icon?: string}[]
      timeLabels: string[]
      budgetLabels: string[]
      unknown: string[]
    }
    const app = createSSRApp(defineComponent({
      setup() {
        const {t} = useI18n()
        const filters = useTipFilters()
        const {timeLabel, budgetLabel} = useTipLabels()
        const time = timeRequiredEditorOptions(t)
        const budget = budgetImpactEditorOptions(t)
        const timeFacet = filters.facets.value.find(facet => facet.id === 'timeRequired')
        const budgetFacet = filters.facets.value.find(facet => facet.id === 'budgetImpact')
        if (timeFacet?.type !== 'checkbox-group' || budgetFacet?.type !== 'checkbox-group') throw new Error('Missing facets')
        result = {
          time, budget, timeFacet: timeFacet.options, budgetFacet: budgetFacet.options,
          timeLabels: time.map(option => timeLabel(option.value)),
          budgetLabels: budget.map(option => budgetLabel(option.value)),
          unknown: [timeLabel('unknown time'), budgetLabel('unknown budget')],
        }
        return () => h('div')
      },
    }))
    app.use(createI18n({legacy: false, locale, messages: {en, nl}}))
    await renderToString(app)

    expect(result.time.map(option => option.value)).toEqual(['short', 'medium', 'long'])
    expect(result.budget.map(option => option.value)).toEqual(['saves_money', 'cheap', 'average', 'investment'])
    expect(result.time.map(option => option.iconCount)).toEqual([1, 2, 3])
    expect(result.budget.map(option => option.iconText)).toEqual(['€', '€', '€€', '€€€'])
    expect(result.budget[0]).toMatchObject({color: 'success'})
    expect(result.budgetFacet.map(option => option.icon)).toEqual([
      'mdi:cash-plus', 'mdi:currency-eur-off', 'mdi:currency-eur', 'mdi:trending-up',
    ])
    expect(result.timeFacet.map(option => [option.value, option.label])).toEqual(result.time.map(option => [option.value, option.title]))
    expect(result.budgetFacet.map(option => [option.value, option.label])).toEqual(result.budget.map(option => [option.value, option.title]))
    expect(result.timeLabels).toEqual(result.time.map(option => option.title))
    expect(result.budgetLabels).toEqual(result.budget.map(option => option.title))
    expect(result.time[0]?.title).toBe(shortLabel)
    expect(result.budget[0]?.title).toBe(savesLabel)
    expect(result.unknown).toEqual(['unknown time', 'unknown budget'])
  })
})
