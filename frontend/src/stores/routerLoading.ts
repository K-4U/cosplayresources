import {defineStore} from 'pinia'
import {ref} from 'vue'

export const useRouterLoadingStore = defineStore('routerLoading', () => {
    const isLoading = ref(false)
    return {isLoading}
})
