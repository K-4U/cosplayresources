import {useI18n} from 'vue-i18n'
import {budgetImpactLabel, timeRequiredLabel} from '../utils/options'

/** Display text for a tip's stored time-required and budget-impact values. */
export function useTipLabels() {
    const {t} = useI18n()

    function timeLabel(value: string) {
        return timeRequiredLabel(value, t)
    }

    function budgetLabel(value: string) {
        return budgetImpactLabel(value, t)
    }

    return {timeLabel, budgetLabel}
}
