import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

export type ToastType = 'success' | 'error' | 'info' | 'warning'

interface ToastItem {
  message: string
  type: ToastType
  timeout: number
  resolve: () => void
}

export const useToastStore = defineStore('toast', () => {
  const show = ref(false)
  const message = ref('')
  const type = ref<ToastType>('info')
  const timeout = ref(3000)

  const queue = ref<ToastItem[]>([])
  const activeToast = ref<ToastItem | null>(null)

  function processQueue() {
    if (show.value || queue.value.length === 0) return

    const next = queue.value.shift()
    if (!next) return

    activeToast.value = next
    message.value = next.message
    type.value = next.type
    timeout.value = next.timeout
    
    // Use nextTick or a small timeout to ensure the previous snackbar is gone
    // but since we watch 'show', we handle the sequence there.
    show.value = true
  }

  watch(show, (newVal) => {
    if (!newVal) {
      if (activeToast.value) {
        activeToast.value.resolve()
        activeToast.value = null
      }
      // Small delay for smooth transition between consecutive toasts
      setTimeout(() => {
        processQueue()
      }, 200)
    }
  })

  function showToast(msg: string, t: ToastType = 'info', time = 3000): Promise<void> {
    return new Promise((resolve) => {
      queue.value.push({
        message: msg,
        type: t,
        timeout: time,
        resolve
      })
      processQueue()
    })
  }

  function update(msg: string, t?: ToastType, time?: number) {
    if (activeToast.value) {
      message.value = msg
      if (t) type.value = t
      if (time !== undefined) timeout.value = time
      // If we changed timeout from -1 to something else, it will start counting down
    }
  }

  async function promise<T>(
    p: Promise<T>,
    msgs: { loading: string; success: string; error: string }
  ): Promise<T> {
    const t = showToast(msgs.loading, 'info', -1)
    try {
      const result = await p
      update(msgs.success, 'success', 3000)
      return result
    } catch (err) {
      update(msgs.error, 'error', 5000)
      throw err
    }
  }

  function success(msg: string) {
    return showToast(msg, 'success')
  }

  function error(msg: string) {
    return showToast(msg, 'error', 5000)
  }

  function info(msg: string) {
    return showToast(msg, 'info')
  }

  function warning(msg: string) {
    return showToast(msg, 'warning')
  }

  return {
    show,
    message,
    type,
    timeout,
    showToast,
    update,
    promise,
    success,
    error,
    info,
    warning
  }
})
