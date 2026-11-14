import {defineStore} from 'pinia'
import {ref} from 'vue'

// Vuetify 4 VSnackbarQueue message type
export interface SnackbarMessage {
  text?: string
    subtitle?: string
  color?: string
  timeout?: number
  promise?: Promise<any>
  success?: (val?: any) => any
  error?: (val?: Error) => any

  [key: string]: any
}

export const useToastStore = defineStore('toast', () => {
  const messages = ref<SnackbarMessage[]>([])

  function show(message: SnackbarMessage | string) {
    const msg = typeof message === 'string' ? {text: message} : message
    messages.value.push(msg)
  }

  function success(text: string) {
    show({text, color: 'success', timeout: 3000})
  }

  function error(text: string) {
    show({text, color: 'error', timeout: 5000})
  }

  function info(text: string) {
    show({text, color: 'info', timeout: 3000})
  }

  function warning(text: string) {
    show({text, color: 'warning', timeout: 4000})
  }

  async function promise<T>(
    p: Promise<T>,
    msgs: { loading: string; success: string; error: string; subtitle?: string }
  ): Promise<T> {
    show({
      text: msgs.loading,
        subtitle: msgs.subtitle,
      color: 'info',
      promise: p,
      success: () => ({text: msgs.success, color: 'success', timeout: 3000}),
      error: () => ({text: msgs.error, color: 'error', timeout: 5000})
    })
    return p
  }

  async function debug<T>(
      condition: boolean,
      p: Promise<T>,
      msgs: { loading: string; success: string; error: string }
  ): Promise<T> {
    if (condition) {
      return promise(p, msgs)
    }
    return p
  }

  return {
    messages,
    show,
    success,
    error,
    info,
    warning,
    promise,
    debug
  }
})
