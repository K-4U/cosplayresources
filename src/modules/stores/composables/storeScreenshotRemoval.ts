import {ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'
import type {ScreenshotRemoveReason} from '@/modules/stores/storeOptions'

type MutationResult = { data?: boolean | null; errors?: readonly { message: string }[] }

/**
 * Staff remove a store's website screenshot (the file is deleted, no capture runs again) or allow it again (a new one is taken).
 * Data failures are already reported by the data gateway; a friendly toast says what did not work.
 */
export function useStoreScreenshotRemoval(storeId: () => string, onChanged: () => void | Promise<void>) {
  const {t} = useI18n()
  const client = useData()
  const toast = useToastStore()
  const busy = ref(false)

  async function run(call: () => Promise<MutationResult>): Promise<void> {
    const {data, errors} = await call()
    if (errors?.length || !data) throw new Error(errors?.map(error => error.message).join('; ') || 'Screenshot lambda returned no result')
  }

  async function remove(reason: ScreenshotRemoveReason): Promise<boolean> {
    busy.value = true
    try {
      await run(() => client.mutations.removeStoreScreenshot({storeId: storeId(), reason}) as Promise<MutationResult>)
      toast.success(t('stores.screenshotRemoval.toast.removed'))
      await onChanged()
      return true
    } catch (error) {
      captureHandledError(error, {context: 'StoreView.removeScreenshot', storeId: storeId()})
      toast.error(t('stores.screenshotRemoval.toast.removeFailed'))
      return false
    } finally {
      busy.value = false
    }
  }

  /** Taking the new screenshot can last up to 30 seconds, like a retake. */
  async function allow(): Promise<boolean> {
    busy.value = true
    const request = run(() => client.mutations.allowStoreScreenshot({storeId: storeId()}) as Promise<MutationResult>)
    toast.promise(request, {
      loading: t('stores.retake.screenshot.loading'),
      subtitle: t('stores.retake.screenshot.hint'),
      success: t('stores.screenshotRemoval.toast.allowed'),
      error: t('stores.screenshotRemoval.toast.allowFailed'),
    })
    try {
      await request
      await onChanged()
      return true
    } catch (error) {
      captureHandledError(error, {context: 'StoreView.allowScreenshot', storeId: storeId()})
      await onChanged()
      return false
    } finally {
      busy.value = false
    }
  }

  return {busy, remove, allow}
}
