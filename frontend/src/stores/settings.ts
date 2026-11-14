import {defineStore} from 'pinia'
import {computed, ref, watch} from 'vue'
import {useData} from '../composables/useData'
import i18n from '../plugins/i18n'
import {captureHandledError} from '@/plugins/sentry'

export type ThemeMode = 'light' | 'dark' | 'auto'
export type DefaultPage = 'home' | 'stores' | 'tips'
export type ViewMode = 'grid' | 'list'
export type AppLanguage = 'en' | 'nl'
export type TipsSortKey = 'default' | 'title-asc' | 'title-desc' | 'votes-desc' | 'votes-asc'
export type StoresSortKey = 'default' | 'name-asc' | 'name-desc' | 'votes-desc' | 'votes-asc'
export type NavLayout = 'rail' | 'topnav'
export const DEFAULT_APP_LANGUAGE: AppLanguage = 'en'
export const DEFAULT_NAV_LAYOUT: NavLayout = 'rail'
export const FIRST_LOGIN_PREFERENCES_BANNER_TRIGGER_KEY = 'cosplay-first-login-preferences-banner'

const STORAGE_KEY = 'cosplay-settings'

function normalizeLanguage(value: unknown): AppLanguage {
    return value === 'nl' ? 'nl' : DEFAULT_APP_LANGUAGE
}

export const useSettingsStore = defineStore('settings', () => {
    const themeMode = ref<ThemeMode>('auto')
    const defaultPage = ref<DefaultPage>('home')
    const tipsViewMode = ref<ViewMode>('grid')
    const storesViewMode = ref<ViewMode>('grid')
    const tipsSortBy = ref<TipsSortKey>('default')
    const storesSortBy = ref<StoresSortKey>('default')
    const language = ref<AppLanguage>(DEFAULT_APP_LANGUAGE)
    const tipWizardDisabled = ref(false)
    const navLayout = ref<NavLayout>(DEFAULT_NAV_LAYOUT)
    const hasSeenPreferencesHint = ref(true)
    const sessionThemeOverride = ref<'light' | 'dark' | null>(null)
    const systemPrefersDark = ref(
        typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false
    )

    const isDark = computed(() => {
        if (sessionThemeOverride.value !== null) return sessionThemeOverride.value === 'dark'
        if (themeMode.value === 'auto') return systemPrefersDark.value
        return themeMode.value === 'dark'
    })

    function setupThemeListener() {
        const mq = window.matchMedia('(prefers-color-scheme: dark)')
        mq.addEventListener('change', (e) => {
            systemPrefersDark.value = e.matches
        })
    }

    function toggleTheme() {
        // Always commit an explicit light/dark preference (not just a
        // transient session override) so the choice survives reloads,
        // matching the Settings page's explicit Light/Dark/Auto options.
        themeMode.value = isDark.value ? 'light' : 'dark'
        sessionThemeOverride.value = null
    }

    let cloudUserId: string | null = null
    let cloudSaveTimeout: number | null = null
    let hydratingFromCloud = false

    function load() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY)
            if (saved) {
                const parsed = JSON.parse(saved)
                themeMode.value = parsed.themeMode ?? 'auto'
                defaultPage.value = parsed.defaultPage ?? 'home'
                tipsViewMode.value = parsed.tipsViewMode ?? 'grid'
                storesViewMode.value = parsed.storesViewMode ?? 'grid'
                tipsSortBy.value = parsed.tipsSortBy ?? 'default'
                storesSortBy.value = parsed.storesSortBy ?? 'default'
                language.value = normalizeLanguage(parsed.language)
                tipWizardDisabled.value = parsed.tipWizardDisabled ?? false
                navLayout.value = parsed.navLayout === 'topnav' ? 'topnav' : DEFAULT_NAV_LAYOUT
                hasSeenPreferencesHint.value = parsed.hasSeenPreferencesHint ?? true
            }
        } catch (err) {
            captureHandledError(err, {context: 'settings.load'})
        }
    }

    function persist() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                themeMode: themeMode.value,
                defaultPage: defaultPage.value,
                tipsViewMode: tipsViewMode.value,
                storesViewMode: storesViewMode.value,
                tipsSortBy: tipsSortBy.value,
                storesSortBy: storesSortBy.value,
                language: language.value,
                tipWizardDisabled: tipWizardDisabled.value,
                navLayout: navLayout.value,
                hasSeenPreferencesHint: hasSeenPreferencesHint.value,
            }))
        } catch (err) {
            captureHandledError(err, {context: 'settings.persist'})
        }
    }

    async function loadFromCloud(userId: string) {
        cloudUserId = userId

        try {
            const client = useData({authMode: 'userPool'})
            const {data} = await client.models.UserSettings.get({userId}, {authMode: 'userPool'})

            if (data) {
                hydratingFromCloud = true
                if (data.themeMode) themeMode.value = data.themeMode as ThemeMode
                if (data.defaultPage) defaultPage.value = data.defaultPage as DefaultPage
                if (data.tipsViewMode) tipsViewMode.value = data.tipsViewMode as ViewMode
                if (data.storesViewMode) storesViewMode.value = data.storesViewMode as ViewMode
                if (data.tipsSortBy) tipsSortBy.value = data.tipsSortBy as TipsSortKey
                if (data.storesSortBy) storesSortBy.value = data.storesSortBy as StoresSortKey
                if (data.language) language.value = normalizeLanguage(data.language)
                if (data.tipWizardDisabled !== null && data.tipWizardDisabled !== undefined) {
                    tipWizardDisabled.value = data.tipWizardDisabled
                }
                if (data.navLayout) navLayout.value = data.navLayout === 'topnav' ? 'topnav' : DEFAULT_NAV_LAYOUT
                if (data.hasSeenPreferencesHint !== null && data.hasSeenPreferencesHint !== undefined) {
                    hasSeenPreferencesHint.value = data.hasSeenPreferencesHint
                }
                persist()
            }
        } catch (err) {
            captureHandledError(err, {context: 'settings.loadFromCloud'})
        } finally {
            hydratingFromCloud = false
        }
    }

    async function saveToCloud() {
        if (!cloudUserId) return

        try {
            const client = useData({authMode: 'userPool'})
            const payload = {
                userId: cloudUserId,
                themeMode: themeMode.value,
                defaultPage: defaultPage.value,
                tipsViewMode: tipsViewMode.value,
                storesViewMode: storesViewMode.value,
                tipsSortBy: tipsSortBy.value,
                storesSortBy: storesSortBy.value,
                language: language.value,
                tipWizardDisabled: tipWizardDisabled.value,
                navLayout: navLayout.value,
                hasSeenPreferencesHint: hasSeenPreferencesHint.value,
            }
            const {data: existing} = await client.models.UserSettings.get({userId: cloudUserId}, {authMode: 'userPool'})

            if (existing) {
                await client.models.UserSettings.update(payload, {authMode: 'userPool'})
            } else {
                await client.models.UserSettings.create(payload, {authMode: 'userPool'})
            }
        } catch (err) {
            captureHandledError(err, {context: 'settings.saveToCloud'})
        }
    }

    function queueCloudSave() {
        if (!cloudUserId || hydratingFromCloud) return

        if (cloudSaveTimeout !== null) {
            window.clearTimeout(cloudSaveTimeout)
        }

        cloudSaveTimeout = window.setTimeout(() => {
            cloudSaveTimeout = null
            void saveToCloud()
        }, 500)
    }

    function clearCloudUser() {
        cloudUserId = null

        if (cloudSaveTimeout !== null) {
            window.clearTimeout(cloudSaveTimeout)
            cloudSaveTimeout = null
        }
    }

    watch(language, (newLanguage) => {
        i18n.global.locale.value = newLanguage
    }, {immediate: true})

    watch([themeMode, defaultPage, tipsViewMode, storesViewMode, tipsSortBy, storesSortBy, language, tipWizardDisabled, navLayout, hasSeenPreferencesHint], () => {
        persist()
        queueCloudSave()
    })

    return {
        themeMode,
        defaultPage,
        tipsViewMode,
        storesViewMode,
        tipsSortBy,
        storesSortBy,
        language,
        tipWizardDisabled,
        navLayout,
        hasSeenPreferencesHint,
        sessionThemeOverride,
        isDark,
        setupThemeListener,
        toggleTheme,
        load,
        loadFromCloud,
        clearCloudUser,
    }
})
