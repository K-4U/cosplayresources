import {createApp} from 'vue'
import {createPinia} from 'pinia'
import './style.css'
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

if (import.meta.env.VITE_E2E_MOCK !== 'true') {
    Amplify.configure(outputs)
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
