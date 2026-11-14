import {defineConfig, loadEnv} from 'vite'
import {join, resolve} from 'path'
import {existsSync, readdirSync} from 'fs'
import VueRouter from 'vue-router/vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import VueDevTools from 'vite-plugin-vue-devtools'
import {sentryVitePlugin} from '@sentry/vite-plugin'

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
export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '')
  const useE2EMock = env.VITE_E2E_MOCK === 'true'
  const shouldUploadSourcemaps = !useE2EMock &&
    mode === 'production' &&
    env.VITE_SENTRY_BRANCH === 'main' &&
    Boolean(env.VITE_SENTRY_RELEASE) &&
    Boolean(env.SENTRY_AUTH_TOKEN) &&
    Boolean(env.SENTRY_ORG) &&
    Boolean(env.SENTRY_FRONTEND_PROJECT)

  const plugins = [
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
  ]

  if (shouldUploadSourcemaps) {
    plugins.push(
      sentryVitePlugin({
        org: env.SENTRY_ORG,
        project: env.SENTRY_FRONTEND_PROJECT,
        authToken: env.SENTRY_AUTH_TOKEN,
        release: {
          name: env.VITE_SENTRY_RELEASE,
        },
        sourcemaps: {
          assets: './dist/**',
        },
      }),
    )
  }

  return {
    resolve: {
        // Mock entries come first: the first matching alias wins, and '@' would otherwise match '@/api/...'.
        alias: {
            ...(useE2EMock
                ? {
                    'aws-amplify/auth': resolve(__dirname, 'src/testing/e2e-mock/auth.ts'),
                    'aws-amplify/utils': resolve(__dirname, 'src/testing/e2e-mock/utils.ts'),
                    '@/api/client': resolve(__dirname, 'src/testing/e2e-mock/data.ts'),
                    '@/api/storage': resolve(__dirname, 'src/testing/e2e-mock/storage.ts'),
                }
                : {}),
            '@': resolve(__dirname, 'src'),
        },
    },
    plugins,
    build: {
      sourcemap: shouldUploadSourcemaps,
    },
  }
})
