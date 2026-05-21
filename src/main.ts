import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import vuetify from './plugins/vuetify'
import router from './router'
// import { Amplify } from 'aws-amplify'

// We will import outputs after the first sandbox/deploy run. 
// For now, let's keep it commented out or use a conditional import if it exists.
// import outputs from '../amplify_outputs.json'
// Amplify.configure(outputs)

const app = createApp(App)
app.use(vuetify)
app.use(router)
app.mount('#app')
