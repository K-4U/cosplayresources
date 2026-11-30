import {defineStore} from 'pinia'
import {ref} from 'vue'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import type {SettingsByModule} from '@/utils/moduleSettings'
import {parseSettingsValues, readSettingsCache, writeSettingsCache} from '@/utils/moduleSettings'

const CLOUD_SAVE_DEBOUNCE_MS = 500

/**
 * Shared state behind `useSettings()`: every module's per-user settings, keyed by `AppModule.key`.
 * Reads come from the localStorage cache synchronously (so theme/language apply at boot); after login the
 * user's `ModuleSettings` rows are hydrated once, and each change is saved to its module's row (debounced).
 */
export const useModuleSettingsStore = defineStore('moduleSettings', () => {
    const values = ref<SettingsByModule>(readSettingsCache())
    /** Incremented on every user-initiated change (not on cloud hydration); the Preferences page toasts on it. */
    const changeCount = ref(0)

    let cloudUserId: string | null = null
    let saveTimeout: number | null = null
    const dirtyModules = new Set<string>()

    function set(moduleKey: string, key: string, value: unknown) {
        const current = values.value[moduleKey] ?? {}
        if (current[key] === value) return

        values.value = {...values.value, [moduleKey]: {...current, [key]: value}}
        writeSettingsCache(values.value)
        dirtyModules.add(moduleKey)
        changeCount.value++
        queueCloudSave()
    }

    async function saveModule(userId: string, moduleKey: string) {
        const client = useData({authMode: 'userPool'})
        const payload = {userId, moduleKey, values: JSON.stringify(values.value[moduleKey] ?? {})}
        const {data: existing} = await client.models.ModuleSettings.get({userId, moduleKey}, {authMode: 'userPool'})

        if (existing) {
            await client.models.ModuleSettings.update(payload, {authMode: 'userPool'})
        } else {
            await client.models.ModuleSettings.create(payload, {authMode: 'userPool'})
        }
    }

    /** Saves every changed module now. Pass `userId` when the caller knows the user before the login watcher does (signup). */
    async function flush(userId?: string) {
        if (userId) cloudUserId = userId
        if (saveTimeout !== null) {
            window.clearTimeout(saveTimeout)
            saveTimeout = null
        }
        if (!cloudUserId) return

        const userIdToSave = cloudUserId
        const modules = [...dirtyModules]
        dirtyModules.clear()

        for (const moduleKey of modules) {
            try {
                await saveModule(userIdToSave, moduleKey)
            } catch (err) {
                dirtyModules.add(moduleKey)
                captureHandledError(err, {context: 'moduleSettings.save', moduleKey})
            }
        }
    }

    function queueCloudSave() {
        if (!cloudUserId) return
        if (saveTimeout !== null) window.clearTimeout(saveTimeout)

        saveTimeout = window.setTimeout(() => {
            saveTimeout = null
            void flush()
        }, CLOUD_SAVE_DEBOUNCE_MS)
    }

    /** Loads the signed-in user's rows (cloud wins per module, except modules with a change still waiting to be saved). */
    async function hydrateFromCloud(userId: string) {
        cloudUserId = userId

        try {
            const client = useData({authMode: 'userPool'})
            // Filter on userId: the owner rule already limits rows for normal users, this keeps it correct for any other caller.
            const hydrated: SettingsByModule = {}
            let nextToken: string | null | undefined
            do {
                const {data, nextToken: token} = await client.models.ModuleSettings.list({
                    filter: {userId: {eq: userId}},
                    nextToken,
                    authMode: 'userPool',
                })
                for (const row of data) hydrated[row.moduleKey] = parseSettingsValues(row.values)
                nextToken = token
            } while (nextToken)

            for (const moduleKey of dirtyModules) delete hydrated[moduleKey]
            if (Object.keys(hydrated).length === 0) return

            values.value = {...values.value, ...hydrated}
            writeSettingsCache(values.value)
        } catch (err) {
            captureHandledError(err, {context: 'moduleSettings.hydrateFromCloud'})
        }
    }

    function clearCloudUser() {
        cloudUserId = null
        dirtyModules.clear()

        if (saveTimeout !== null) {
            window.clearTimeout(saveTimeout)
            saveTimeout = null
        }
    }

    return {values, changeCount, set, flush, hydrateFromCloud, clearCloudUser}
})
