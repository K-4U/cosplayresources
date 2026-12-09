export const TIME_REQUIRED_OPTIONS = [
  {value: 'short', labelKey: 'tips.time.short', iconCount: 1},
  {value: 'medium', labelKey: 'tips.time.medium', iconCount: 2},
  {value: 'long', labelKey: 'tips.time.long', iconCount: 3},
] as const

export const BUDGET_IMPACT_OPTIONS = [
  {value: 'saves_money', labelKey: 'tips.budget.savesMoney', icon: 'mdi:cash-plus', iconText: '€', color: 'success'},
  {value: 'cheap', labelKey: 'tips.budget.cheap', icon: 'mdi:currency-eur-off', iconText: '€'},
  {value: 'average', labelKey: 'tips.budget.average', icon: 'mdi:currency-eur', iconText: '€€'},
  {value: 'investment', labelKey: 'tips.budget.investment', icon: 'mdi:trending-up', iconText: '€€€'},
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
