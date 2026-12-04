import {ref} from 'vue'
import {captureHandledError} from '@/plugins/sentry'

/** A question to answer before an action goes ahead (publish, unpublish, discard, delete). Texts are already translated. */
export interface ConfirmRequest {
  message: string
  confirmLabel: string
  confirmIcon?: string
  /** Button colour: `error` (default) for something destructive, `primary` for the safe main action. */
  color?: string
  /** Focus the confirm button so Enter confirms: only for a safe action. */
  focusConfirm?: boolean
  onConfirm: () => unknown
}

// Module-level, like the actions registry: the one confirm dialog mounted in App.vue answers every action.
const request = ref<ConfirmRequest | null>(null)

/**
 * The confirm step of an action. An action that needs one calls `ask(...)` from its `run`, so the key (`P`) and the
 * actions dialog both go through the same question.
 */
export function useActionConfirm() {
  return {
    request,
    ask(next: ConfirmRequest) {
      request.value = next
    },
    cancel() {
      request.value = null
    },
    accept() {
      const current = request.value
      request.value = null
      if (!current) return
      const report = (error: unknown) => captureHandledError(error, {context: 'ActionConfirm.confirm'})
      try {
        Promise.resolve(current.onConfirm()).catch(report)
      } catch (error) {
        report(error)
      }
    },
  }
}
