import type {DashboardMetrics, StorageMetrics} from '@/modules/metrics/types'

/** Fixed figures for the `adminMetrics` and `storageMetrics` mocks (the Lambda aggregates the real tables). */
const days = (count: number) => Array.from({length: count}, (_, i) => {
  const d = new Date(Date.UTC(2026, 11, 7 - (count - 1 - i)))
  return d.toISOString().slice(0, 10)
})

export function mockDashboard(): DashboardMetrics {
  return {
    generatedAt: '2026-12-07T08:00:00.000Z',
    community: {
      totalMembers: 42,
      signups: {current: 12, previous: 8},
      activeContributors: {current: 9, previous: 9},
      returningMembers: 5,
      publishedTips: {current: 7, previous: 3},
      publishedStores: {current: 2, previous: 4},
      publishedNews: {current: 1, previous: 0},
    },
    groups: [
      {group: 'Cosplayer', members: 20, joins: {current: 6, previous: 2}, leaves: {current: 1, previous: 0}},
      {group: 'Photographer', members: 8, joins: {current: 2, previous: 1}, leaves: {current: 0, previous: 0}},
    ],
    engagement: {
      views: {current: 1500, previous: 1000},
      favouriteAdds: {current: 30, previous: 20},
      favouriteRemoves: {current: 4, previous: 6},
      comments: {current: 11, previous: 10},
      daily: days(30).map((day, i) => ({day, views: 40 + i, favouriteAdds: i % 3, favouriteRemoves: i % 5 === 0 ? 1 : 0, signups: i % 4 === 0 ? 1 : 0, comments: i % 2})),
    },
    items: [
      {entityType: 'Tip', id: 'tip-1', title: 'Metrics Tip Alpha', status: 'published', views: {current: 300, previous: 100}, favourites: 12, favouriteAdds: {current: 5, previous: 1}, favouriteRemoves: {current: 0, previous: 0}, comments: 3, newComments: {current: 2, previous: 1}},
      {entityType: 'Store', id: 'store-1', title: 'Metrics Store Beta', status: 'published', views: {current: 90, previous: 120}, favourites: 4, favouriteAdds: {current: 1, previous: 2}, favouriteRemoves: {current: 1, previous: 0}, comments: 0, newComments: {current: 0, previous: 0}},
      {entityType: 'NewsItem', id: 'news-1', title: 'Metrics News Gamma', status: 'published', views: {current: 40, previous: 0}, favourites: null, favouriteAdds: {current: 0, previous: 0}, favouriteRemoves: {current: 0, previous: 0}, comments: 1, newComments: {current: 1, previous: 0}},
    ],
    moderation: {
      openReports: 2,
      openSuggestions: 1,
      stale: 1,
      oldestOpenAt: '2026-11-20T10:00:00.000Z',
      decidedLast30Days: 5,
      latestDecisions: [
        {kind: 'report', targetModule: 'Tip', targetId: 'tip-9', detail: 'spam', status: 'confirmed', decidedAt: '2026-12-05T10:00:00.000Z', decidedByName: 'moderator'},
      ],
    },
  }
}

export function mockStorage(): StorageMetrics {
  return {
    generatedAt: '2026-12-07T03:00:00.000Z',
    totals: {bytes: 52_428_800, objects: 120},
    categories: [
      {category: 'profile', bytes: 5_242_880, objects: 20},
      {category: 'tipImages', bytes: 41_943_040, objects: 90},
      {category: 'featured', bytes: 3_145_728, objects: 8},
      {category: 'other', bytes: 2_097_152, objects: 2},
    ],
    history: days(7).map((day, i) => ({day, bytes: 40_000_000 + i * 2_000_000, objects: 100 + i * 3, categories: {profile: 4_000_000, tipImages: 30_000_000 + i * 2_000_000, featured: 3_000_000, other: 2_000_000}})),
    owners: [
      {ownerKey: 'folder-1', userId: 'user-1', name: 'Storage Heavy Member', bytes: 30_000_000, objects: 50, profileBytes: 1_000_000, tipImageBytes: 29_000_000},
      {ownerKey: 'folder-2', userId: null, name: null, bytes: 1_000_000, objects: 3, profileBytes: 0, tipImageBytes: 1_000_000},
    ],
    tips: [
      {tipId: 'tip-1', title: 'Metrics Tip Alpha', ownerName: 'Storage Heavy Member', status: 'published', bytes: 20_000_000, objects: 12},
    ],
    largestFiles: [
      {key: 'public/tips/images/folder-1/big.jpg', bytes: 8_000_000, category: 'tipImages', ownerName: 'Storage Heavy Member', lastModified: '2026-12-01T10:00:00.000Z'},
    ],
    unlinked: {bytes: 2_000_000, objects: 4, files: []},
    omitted: {owners: 0, tips: 0, unlinkedFiles: 0},
  }
}
