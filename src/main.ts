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
import outputs from '../amplify_outputs.json'
import './plugins/mdEditorLocales'
import {installPermissionsDevtools} from './plugins/devtools'
import {initSentry} from './plugins/sentry'
import {initRum} from './plugins/rum'
import {AUTH_CUSTOM_DOMAIN} from '@amplify/modules/generic/shared/config'
import {withApiDomain} from './utils/apiEndpoint'
import {CDN_DOMAIN} from './utils/assetUrl'
import {registerOwnImageHost} from './utils/externalImages'

const configuredOutputs = {
    ...outputs,
    auth: outputs.auth ? {
        ...outputs.auth,
        oauth: outputs.auth.oauth && window.location.hostname.endsWith('cosplayresources.nl')
            ? {
                ...outputs.auth.oauth,
                domain: AUTH_CUSTOM_DOMAIN,
            }
            : outputs.auth.oauth,
    } : outputs.auth,
}

if (import.meta.env.VITE_E2E_MOCK !== 'true') {
    Amplify.configure(withApiDomain(configuredOutputs))
}

registerOwnImageHost(CDN_DOMAIN)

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
initRum(router)
