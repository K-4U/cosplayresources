import {defineConfig, loadEnv} from 'vite'
import {join, resolve} from 'path'
import {existsSync, readdirSync} from 'fs'
import VueRouter from 'vue-router/vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import VueDevTools from 'vite-plugin-vue-devtools'
import {sentryVitePlugin} from '@sentry/vite-plugin'
import {BETA} from './amplify/modules/generic/shared/config'
import {readSchemaAuth} from './tests/unit/helpers/schemaAuth'

/**
 * E2E mock build only: `virtual:e2e-schema-policy` is the data schema's authorization rules per model, read from
 * `amplify/` by the same reader as `tests/unit/schema-auth.test.ts`, so the mock enforces what the API enforces.
 */
function e2eSchemaPolicy() {
  const id = 'virtual:e2e-schema-policy'
  return {
    name: 'e2e-schema-policy',
    resolveId: (source: string) => (source === id ? `\0${id}` : null),
    load(source: string) {
      if (source !== `\0${id}`) return null
      const policy = Object.fromEntries([...readSchemaAuth().values()]
        .filter((entry) => entry.kind === 'model')
        .map((entry) => [entry.name, {rules: entry.rules, disabledOps: entry.disabledOps}]))
      return `export default ${JSON.stringify(policy)}`
    },
  }
}

/** Closed beta: search engines may fetch a page but not list it. A meta tag, so crawlers of shared links still get their preview. */
function betaNoindex() {
  return {
    name: 'beta-noindex',
    transformIndexHtml: () => (BETA ? [{tag: 'meta', attrs: {name: 'robots', content: 'noindex'}, injectTo: 'head-prepend' as const}] : []),
  }
}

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

// Dev-only: pages are lazy routes behind the `vue-router/auto-routes` virtual module, which Vite's
// dependency scanner can't follow, and vite-plugin-vuetify's auto-import rewrites templates into
// per-component `vuetify/components/VXxx` imports the scanner never sees either. Anything not
// pre-bundled up front is discovered the first time its page is opened, which makes Vite re-optimize
// and force a FULL PAGE RELOAD -- the URL snaps back to wherever you were. Listing everything here
// up front avoids those mid-session reloads.
function vuetifyOptimizeDeps() {
  const componentsDir = resolve(__dirname, 'node_modules/vuetify/lib/components')
  if (!existsSync(componentsDir)) return []

  return readdirSync(componentsDir, {withFileTypes: true})
    .filter(d => d.isDirectory())
    .map(d => `vuetify/components/${d.name}`)
}

const OPTIMIZE_DEPS_INCLUDE = [
  '@vavt/v3-extension',
  '@vee-validate/zod',
  'markdown-it',
  'vee-validate',
  'zod',
]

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
    vuetify({autoImport: true, styles: {configFile: 'src/styles/settings.scss'}}),
    VueDevTools(),
    betaNoindex(),
  ]

  if (useE2EMock) plugins.push(e2eSchemaPolicy())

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
        alias: {
            '@': resolve(__dirname, 'src'),
            '@amplify': resolve(__dirname, 'amplify'),
    '#shared': resolve(__dirname, 'amplify/modules/generic/shared'),
    '#modules': resolve(__dirname, 'amplify/modules'),
    '#frontend': resolve(__dirname, 'src'),
            ...(useE2EMock
                ? {
                    'aws-amplify/auth': resolve(__dirname, 'src/testing/e2e-mock/auth.ts'),
                    'aws-amplify/data': resolve(__dirname, 'src/testing/e2e-mock/data.ts'),
                    'aws-amplify/storage': resolve(__dirname, 'src/testing/e2e-mock/storage.ts'),
                    'aws-amplify/utils': resolve(__dirname, 'src/testing/e2e-mock/utils.ts'),
                }
                : {}),
        },
    },
    plugins,
    optimizeDeps: {
      include: [...OPTIMIZE_DEPS_INCLUDE, ...vuetifyOptimizeDeps()],
    },
    build: {
      sourcemap: shouldUploadSourcemaps,
    },
  }
})
