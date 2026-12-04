import {computed, ref} from 'vue'
import {useSettings} from '@/composables/useSettings'
import {USERS_MODULE_KEY, USERS_SETTINGS} from '@/modules/users/settings'

// Shared by every caller, like the rest of the app shell state.
const systemPrefersDark = ref(
    typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false,
)

/** The Users module's app-wide preferences (theme, language, nav layout, ...) plus the derived dark-mode state. */
export function useUserPreferences() {
    const settings = useSettings(USERS_MODULE_KEY, USERS_SETTINGS)

    const isDark = computed(() => settings.themeMode === 'auto' ? systemPrefersDark.value : settings.themeMode === 'dark')

    function setupThemeListener() {
        const mq = window.matchMedia('(prefers-color-scheme: dark)')
        mq.addEventListener('change', (e) => {
            systemPrefersDark.value = e.matches
        })
    }

    /** Commits an explicit light/dark choice (not a session override), so it survives reloads like the Preferences page. */
    function toggleTheme() {
        settings.themeMode = isDark.value ? 'light' : 'dark'
    }

    return {settings, isDark, setupThemeListener, toggleTheme}
}
