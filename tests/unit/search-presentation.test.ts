import {describe, expect, it, vi} from 'vitest'
import {createSSRApp, defineComponent, h} from 'vue'
import {renderToString} from 'vue/server-renderer'
import {createI18n} from 'vue-i18n'
import en from '@/locales/en.json'
import SearchHitFacts from '@/components/search/SearchHitFacts.vue'
import SearchHitRow from '@/components/search/SearchHitRow.vue'
import {searchPresentation} from '@/modules'
import {StoreModule} from '@/modules/stores'
import type {SearchHit} from '@/utils/search'

vi.mock('@/utils/assetUrl', () => ({getAssetUrl: (key: string) => `https://cdn.test/${key}`}))

async function renderFacts(hit: Partial<SearchHit> & Pick<SearchHit, 'type'>) {
  const app = createSSRApp({render: () => h(SearchHitFacts, {hit: hit as SearchHit})})
  app.use(createI18n({legacy: false, locale: 'en', messages: {en}}))
  app.component('v-icon', defineComponent({setup: (_, {slots}) => () => h('i', slots.default?.())}))
  return renderToString(app)
}

async function renderRow(hit: Partial<SearchHit> & Pick<SearchHit, 'type' | 'id' | 'title'>, query = '') {
  const app = createSSRApp({render: () => h(SearchHitRow, {hit: hit as SearchHit, query})})
  app.use(createI18n({legacy: false, locale: 'en', messages: {en}}))
  for (const tag of ['v-icon', 'v-card', 'v-chip']) {
    app.component(tag, defineComponent({setup: (_, {slots}) => () => h('div', slots.default?.())}))
  }
  return renderToString(app)
}

describe('search presentation', () => {
  it('renders store and tip facts with their existing labels and order', async () => {
    const store = await renderFacts({type: 'store', priceRange: 'budget', shippingTime: 'next_day', shipFrom: ['eu']})
    expect(store).toMatch(/Budget[\s\S]*Next day[\s\S]*EU/)
    const tip = await renderFacts({type: 'tip', skillLevel: 2, timeRequired: 'short', budgetImpact: 'cheap', readingMinutes: 3})
    expect(tip).toMatch(/Easy[\s\S]*Under 1 hour[\s\S]*Cheap[\s\S]*3 min read/)
  })

  it('renders no facts for profiles, news or unknown types', async () => {
    for (const type of ['profile', 'news', 'unknown']) {
      expect(await renderFacts({type})).not.toContain('flex-wrap')
    }
    expect(searchPresentation('unknown')).toBeNull()
    expect(searchPresentation('toString')).toBeNull()
  })

  it('uses the same type icon for each result and group', () => {
    expect(['tip', 'store', 'profile', 'news'].map(type => searchPresentation(type)?.icon)).toEqual([
      'mdi:lightbulb-on', 'mdi:store', 'mdi:account', 'mdi:newspaper-variant-outline',
    ])
  })

  it('omits a disabled module from presentation, results and browse actions', () => {
    const enabled = StoreModule.enabled
    try {
      StoreModule.enabled = () => false
      expect(searchPresentation('store')).toBeNull()
      expect(searchPresentation('tip')?.browseTo).toBe('/tips')
    } finally {
      StoreModule.enabled = enabled
    }
  })

  it('uses the store favicon treatment and closed badge, and round profile images', async () => {
    const store = await renderRow({type: 'store', id: 's', title: 'Shop', imageKey: 'https://example.test/favicon.ico', closed: true})
    expect(store).toContain('object-contain p-3')
    expect(store).toContain('Closed')
    const open = await renderRow({type: 'store', id: 's', title: 'Shop', closed: false})
    expect(open).not.toContain('Closed')
    const profile = await renderRow({type: 'profile', id: 'p', title: 'Name', imageKey: 'avatar.webp'})
    expect(profile).toContain('rounded-full')
    expect(profile).toContain('object-cover')
    expect(profile).not.toContain('Closed')
  })

  it('renders the tip author byline and highlights ordinary subtitles', async () => {
    const tip = await renderRow({type: 'tip', id: 't', title: 'Tip', author: 'Foam Fan'}, 'foam')
    expect(tip).toContain('By Foam Fan')
    expect(tip).not.toContain('<mark')
    const profile = await renderRow({type: 'profile', id: 'p', title: 'Person', subtitle: 'foamfan'}, 'foam')
    expect(profile).toContain('<mark')
    expect(profile).toContain('foam</mark>')
  })
})
