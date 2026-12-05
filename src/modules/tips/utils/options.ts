export const TIME_REQUIRED_OPTIONS = [
  {value: 'short', labelKey: 'tips.timeShort', iconCount: 1},
  {value: 'medium', labelKey: 'tips.timeMedium', iconCount: 2},
  {value: 'long', labelKey: 'tips.timeLong', iconCount: 3},
] as const

export const BUDGET_IMPACT_OPTIONS = [
  {value: 'saves_money', labelKey: 'tips.budgetSavesMoney', icon: 'mdi:cash-plus', iconText: '€', color: 'success'},
  {value: 'cheap', labelKey: 'tips.budgetCheap', icon: 'mdi:currency-eur-off', iconText: '€'},
  {value: 'average', labelKey: 'tips.budgetAverage', icon: 'mdi:currency-eur', iconText: '€€'},
  {value: 'investment', labelKey: 'tips.budgetInvestment', icon: 'mdi:trending-up', iconText: '€€€'},
] as const

type Translate = (key: string) => string

export function timeRequiredLabel(value: string, translate: Translate): string {
  const option = TIME_REQUIRED_OPTIONS.find(item => item.value === value)
  return option ? translate(option.labelKey) : value
}

export function budgetImpactLabel(value: string, translate: Translate): string {
  const option = BUDGET_IMPACT_OPTIONS.find(item => item.value === value)
  return option ? translate(option.labelKey) : value
}

export function timeRequiredEditorOptions(translate: Translate) {
  return TIME_REQUIRED_OPTIONS.map(option => ({
    title: translate(option.labelKey), value: option.value, iconCount: option.iconCount,
  }))
}

export function budgetImpactEditorOptions(translate: Translate) {
  return BUDGET_IMPACT_OPTIONS.map(option => ({
    title: translate(option.labelKey), value: option.value, iconText: option.iconText,
    ...('color' in option ? {color: option.color} : {}),
  }))
}
