import Aura from '@primevue/themes/aura';

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
    compatibilityDate: '2024-04-03',
    devtools: {enabled: true},
    modules: [
        '@nuxt/devtools',
        '@primevue/nuxt-module',
        '@sidebase/nuxt-auth'
    ],
    primevue: {
        options: {
            theme: {
                preset: Aura
            }
        }
    },
    auth: {
        isEnabled: true,
        disableServerSideAuth: false,
        originEnvKey: 'AUTH_ORIGIN',
        baseURL: 'http://localhost:3000/api/auth',
        sessionRefresh: {
            enablePeriodically: true,
            enableOnWindowFocus: true,
        },
        provider: {
            type: 'authjs',
            defaultProvider: 'keycloak',
        },
        globalAppMiddleware: true,
    }
})