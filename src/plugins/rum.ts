import type {Router} from 'vue-router'
import {AwsRum} from 'aws-rum-web'
import outputs from '../../amplify_outputs.json'
import {buildRumConfig, createGuestCredentialsProvider, readRumSettings, rumPageView} from '@/utils/rum'

/**
 * CloudWatch RUM: cookie-less analytics (page views, performance, JS errors). Production on `main` only, like Sentry:
 * the backend writes `custom.rum` to `amplify_outputs.json` on that branch only. Nothing is created or sent until the
 * router has finished its first navigation, i.e. the app has started normally. See src/utils/rum.ts for the privacy rules.
 */
export function initRum(router: Router) {
    if (!import.meta.env.PROD || import.meta.env.VITE_E2E_MOCK === 'true') return

    const settings = readRumSettings(outputs)
    if (!settings) return

    router.isReady().then(() => {
        const rum = new AwsRum(
            settings.applicationId,
            import.meta.env.VITE_SENTRY_RELEASE || 'unknown',
            settings.region,
            buildRumConfig(settings),
        )
        rum.setAwsCredentials(createGuestCredentialsProvider(settings))

        // The first page (the navigation that just finished), then every later route change.
        rum.recordPageView(rumPageView(router.currentRoute.value))
        router.afterEach((to, _from, failure) => {
            if (!failure) rum.recordPageView(rumPageView(to))
        })
    }).catch((error) => {
        // Telemetry must never break the app.
        console.warn('[RUM] init failed, continuing without analytics', error)
    })
}
