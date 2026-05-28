import {defineConfig} from 'vite'
import VueRouter from 'vue-router/vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import VueDevTools from 'vite-plugin-vue-devtools'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    VueRouter({
      routesFolder: 'src/views',
      extensions: ['.vue'],
    }),
    vue(),
    vuetify({ autoImport: true }),
      VueDevTools(),
  ],
})
