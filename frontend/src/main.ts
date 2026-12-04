import {createApp} from 'vue'
import {createPinia} from 'pinia'
import './styles/fonts.css'
import './styles/tailwind.css'
import './styles/md-editor.css'
import App from './App.vue'
import vuetify from './plugins/vuetify'
import i18n from './plugins/i18n'
import caslPlugin from './plugins/casl'
import router from './router'
import {Amplify} from 'aws-amplify'
import './plugins/mdEditorLocales'
import {installPermissionsDevtools} from './plugins/devtools'
import {initSentry} from './plugins/sentry'
import {amplifyAuthConfig, loadBackendConfig} from './config/backend'

async function start() {
    // config.json comes from the CDK deploy (falls back to VITE_* values in local dev).
    await loadBackendConfig()

    if (import.meta.env.VITE_E2E_MOCK !== 'true') {
        // Amplify is used for Cognito auth only; data and storage go through the REST API (src/api).
        Amplify.configure(amplifyAuthConfig())
    }

    const app = createApp(App)
    const pinia = createPinia()
    app.use(pinia)
    app.use(vuetify)
    app.use(i18n)
    app.use(caslPlugin)
    app.use(router)
    initSentry(app, router)

    if (import.meta.env.DEV) {
        installPermissionsDevtools(app)
    }

    app.mount('#app')
}

void start()
