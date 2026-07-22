import {defineConfig} from 'vite'
import {join, resolve} from 'path'
import {existsSync, readdirSync} from 'fs'
import VueRouter from 'vue-router/vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import VueDevTools from 'vite-plugin-vue-devtools'

function discoverModuleRoutes() {
  const modulesDir = resolve(__dirname, 'src/modules')
  if (!existsSync(modulesDir)) return []

  return readdirSync(modulesDir, {withFileTypes: true})
    .filter(d => d.isDirectory())
    .flatMap(({name: slug}) => {
      const routes = []

        if (slug === 'users') {
            const subViews: { sub: string; path: string }[] = [
                {sub: 'auth', path: '/'},
                {sub: 'profile', path: 'profile/'},
                {sub: 'preferences', path: 'preferences/'},
            ]
            for (const {sub, path} of subViews) {
                const dir = join(modulesDir, slug, 'views', sub)
                if (existsSync(dir)) routes.push({src: `src/modules/${slug}/views/${sub}`, path})
            }
        } else {
            const viewsDir = join(modulesDir, slug, 'views')
            if (existsSync(viewsDir))
                routes.push({src: `src/modules/${slug}/views`, path: `${slug}/`})
        }

        const adminDir = join(modulesDir, slug, 'admin')
      if (existsSync(adminDir))
        routes.push({src: `src/modules/${slug}/admin`, path: `admin/${slug}/`})

        return routes
    })
}

// https://vite.dev/config/
export default defineConfig({
  resolve: {
      alias: {
          '@': resolve(__dirname, 'src'),
          '@amplify': resolve(__dirname, 'amplify'),
      },
  },
  plugins: [
    VueRouter({
      routesFolder: [
        'src/views',
        ...discoverModuleRoutes(),
      ],
      extensions: ['.vue'],
    }),
    vue(),
    vuetify({autoImport: true}),
    VueDevTools(),
  ],
})
