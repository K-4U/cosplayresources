import {computed} from 'vue'
import {useTheme} from 'vuetify'

/** Series colours from the active Vuetify theme, so the charts follow light / dark mode. */
export function useChartColors() {
    const theme = useTheme()
    return computed(() => {
        const c = theme.current.value.colors
        return {
            tones: {primary: c.primary, secondary: c.secondary, success: c.success, error: c.error, warning: c.warning, info: c.info},
            series: [c.primary, c.secondary, c.success, c.warning, c.info, c.error],
            text: c['on-surface'],
            grid: `${c['on-surface']}22`,
        }
    })
}
