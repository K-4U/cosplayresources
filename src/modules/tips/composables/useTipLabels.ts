import {useI18n} from 'vue-i18n'

/** Display text for a tip's stored time-required and budget-impact values. */
export function useTipLabels() {
    const {t} = useI18n()

    function timeLabel(value: string) {
        const map: Record<string, string> = {
            short: t('tips.timeShort'),
            medium: t('tips.timeMedium'),
            long: t('tips.timeLong'),
        }
        return map[value] ?? value
    }

    function budgetLabel(value: string) {
        const map: Record<string, string> = {
            saves_money: t('tips.budgetSavesMoney'),
            cheap: t('tips.budgetCheap'),
            average: t('tips.budgetAverage'),
            investment: t('tips.budgetInvestment'),
        }
        return map[value] ?? value
    }

    return {timeLabel, budgetLabel}
}
