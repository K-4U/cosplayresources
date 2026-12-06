import type {AppModule} from '../types'
import MetricsAdminTiles from './components/MetricsAdminTiles.vue'

/**
 * Admin-only site metrics: the dashboard (`/admin/metrics`: community, engagement, moderation) for Moderators and Admins,
 * and storage usage (`/admin/metrics/storage`) for Admins. The `adminMetrics` and `storageMetrics` queries stay
 * authoritative; CASL only decides what the interface offers. Decisions: brainstorms/2026-12-06-site-metrics.md.
 */
export const MetricsModule = {
  key: 'Metrics',
  slug: 'metrics',
  i18nKey: 'metrics.title',
  icon: 'mdi:chart-line',
  groupActions: {
    Moderator: ['review'],
  },
  adminTiles: {component: MetricsAdminTiles, ability: {action: 'review'}},
  enabled: () => true,
} satisfies AppModule
