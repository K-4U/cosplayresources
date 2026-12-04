import type {Page} from '@playwright/test'
import {signInAsPersona, type Persona} from './personas'

/**
 * Seed data for the "browse and read" journeys. Several tips / stores / news items with different tags, levels,
 * titles and dates so that search, filters and sort can really be told apart. Replaces whole models through
 * `window.__E2E_MOCK_SEED__` (see README); users and profiles keep the defaults of the mock.
 */

// Ids of the mock users (src/testing/e2e-mock/state.ts).
export const USER_ID = {
  admin: 'mock-user-admin',
  moderator: 'mock-user-moderator',
  cosplayer: 'mock-user-editor', // persona `user`
  maker2: 'mock-user-other', // persona `user2`
} as const

const day = (n: number) => `2026-03-${String(n).padStart(2, '0')}T10:00:00.000Z`

export const TIP_TAGS = [
  {id: 'tt-painting', name: 'Painting', slug: 'painting', categoryId: 'ttc-techniques'},
  {id: 'tt-sculpting', name: 'Sculpting', slug: 'sculpting', categoryId: 'ttc-techniques'},
  {id: 'tt-wigs', name: 'Wigs', slug: 'wigs', categoryId: 'ttc-techniques'},
]

export const TIPS = [
  {
    id: 'tip-prime',
    title: 'Prime EVA foam before painting',
    content: 'Use **flexible primer** in thin coats.\n\n## Why it matters\n\nPaint cracks on bare foam.',
    published: true,
    tagIds: ['tt-painting'],
    skillLevel: 1,
    timeRequired: 'short',
    budgetImpact: 'cheap',
    readingMinutes: 1,
    requiredMaterials: ['EVA foam', 'Flexible primer'],
    owner: USER_ID.cosplayer,
    createdAt: day(1),
    updatedAt: day(1),
  },
  {
    id: 'tip-worbla',
    title: 'Sculpt Worbla armour details',
    content: 'Heat the sheet and press it over a textured mould.',
    published: true,
    tagIds: ['tt-sculpting'],
    skillLevel: 4,
    timeRequired: 'long',
    budgetImpact: 'investment',
    readingMinutes: 3,
    requiredMaterials: ['Worbla'],
    owner: USER_ID.maker2,
    createdAt: day(2),
    updatedAt: day(2),
  },
  {
    id: 'tip-wig',
    title: 'Style a lace front wig',
    content: 'Use heat resistant fibre and a steamer.',
    published: true,
    tagIds: ['tt-wigs'],
    skillLevel: 3,
    timeRequired: 'medium',
    budgetImpact: 'average',
    readingMinutes: 2,
    requiredMaterials: ['Lace front wig'],
    owner: USER_ID.maker2,
    createdAt: day(3),
    updatedAt: day(3),
  },
  {
    id: 'tip-wigpaint',
    title: 'Weather a wig with acrylic paint',
    content: 'Dry brush a little acrylic over the fibres.',
    published: true,
    tagIds: ['tt-painting', 'tt-wigs'],
    skillLevel: 2,
    owner: USER_ID.admin,
    createdAt: day(4),
    updatedAt: day(4),
  },
  {
    // Owned by persona `user`; must stay invisible for everybody who may not edit it.
    id: 'tip-draft',
    title: 'Secret unfinished tip',
    content: 'Draft text nobody should read yet.',
    published: false,
    tagIds: ['tt-painting'],
    skillLevel: 2,
    owner: USER_ID.cosplayer,
    createdAt: day(5),
    updatedAt: day(5),
  },
]

export const STORE_TAGS = [
  {id: 'st-foam', name: 'Foam', slug: 'foam', categoryId: 'stc-materials'},
  {id: 'st-wigs', name: 'Wigs', slug: 'wigs', categoryId: 'stc-materials'},
  {id: 'st-fabric', name: 'Fabric', slug: 'fabric', categoryId: 'stc-materials'},
]

export const STORES = [
  {
    id: 'store-foam',
    name: 'Foam Depot',
    url: 'https://www.foamdepot.example/shop',
    description: 'Foam and **thermoplastics** for armour builds.',
    faviconUrl: 'https://favicons.test/foam-depot.svg',
    tagIds: ['st-foam'],
    priceRange: 'budget',
    shippingTime: 'several_days',
    shipFrom: ['eu'],
    paymentMethods: ['ideal', 'paypal'],
    customerServiceLanguages: ['en', 'nl'],
    published: true,
    owner: USER_ID.admin,
    createdAt: day(1),
    updatedAt: day(1),
  },
  {
    id: 'store-wigs',
    name: 'Wig Wonders',
    url: 'https://wigwonders.example',
    description: 'Heat resistant wigs in every colour.',
    faviconUrl: 'https://favicons.test/wig-wonders.svg',
    tagIds: ['st-wigs'],
    priceRange: 'premium',
    shippingTime: 'several_weeks',
    shipFrom: ['china'],
    paymentMethods: ['paypal'],
    published: true,
    owner: USER_ID.maker2,
    createdAt: day(2),
    updatedAt: day(2),
  },
  {
    id: 'store-fabric',
    name: 'Fabric Fiesta',
    url: 'https://fabricfiesta.example',
    description: 'Cotton, satin and lace by the metre.',
    faviconUrl: 'https://favicons.test/fabric-fiesta.svg',
    tagIds: ['st-fabric'],
    priceRange: 'mid-range',
    shippingTime: 'next_day',
    shipFrom: ['us'],
    paymentMethods: ['credit_card'],
    published: true,
    owner: USER_ID.cosplayer,
    createdAt: day(3),
    updatedAt: day(3),
  },
  {
    // Sells the same material as Foam Depot, so it is an "alternative store" for it.
    id: 'store-planet',
    name: 'Craft Foam Planet',
    url: 'https://craftfoamplanet.example',
    description: 'More foam, but cheaper.',
    faviconUrl: 'https://favicons.test/craft-foam-planet.svg',
    tagIds: ['st-foam'],
    priceRange: 'budget',
    shippingTime: 'same_day',
    shipFrom: ['eu', 'us'],
    paymentMethods: ['ideal'],
    published: true,
    owner: USER_ID.admin,
    createdAt: day(4),
    updatedAt: day(4),
  },
]

export const NEWS = [
  {
    id: 'news-convention',
    title: 'Convention season guide',
    summary: 'Which events are worth a trip this year.',
    content: 'A long read about **conventions** this year.\n\n## Dates\n\nEvery event has a date.',
    published: true,
    owner: USER_ID.admin,
    createdAt: day(1),
    updatedAt: day(1),
  },
  {
    id: 'news-community',
    title: 'Community meetup recap',
    summary: 'Photos and highlights from the meetup.',
    content: 'We met, we sewed, we laughed.',
    published: true,
    owner: USER_ID.moderator,
    createdAt: day(5),
    updatedAt: day(5),
  },
  {
    id: 'news-redesign',
    title: 'Site redesign launched',
    summary: 'The new look is live.',
    content: 'The **redesign** is here.\n\n## What changed\n\nEverything got warmer.',
    published: true,
    owner: USER_ID.admin,
    createdAt: day(10),
    updatedAt: day(10),
  },
  {
    id: 'news-unpublished',
    title: 'Unannounced plans',
    summary: 'Not for the public yet.',
    content: 'Secret.',
    published: false,
    owner: USER_ID.admin,
    createdAt: day(20),
    updatedAt: day(20),
  },
]

export const COMMENTS = [
  {
    id: 'comment-1',
    tipId: 'tip-prime',
    content: 'Thanks, this saved my armour',
    commentType: 'suggestion',
    owner: USER_ID.maker2,
    createdAt: day(6),
    updatedAt: day(6),
  },
  {
    id: 'comment-2',
    tipId: 'tip-prime',
    parentCommentId: 'comment-1',
    content: 'Glad it helped you',
    owner: USER_ID.cosplayer,
    createdAt: day(7),
    updatedAt: day(7),
  },
  {id: 'comment-3', storeId: 'store-foam', content: 'Fast delivery to Belgium', owner: USER_ID.maker2, createdAt: day(6), updatedAt: day(6)},
  {id: 'comment-4', newsItemId: 'news-redesign', content: 'Love the new colours', owner: USER_ID.maker2, createdAt: day(11), updatedAt: day(11)},
]

export const VOTES = [
  // tip-prime: 2 x "worked", 1 x "did not work"  (net +1)
  {id: 'vote-1', tipId: 'tip-prime', value: 1, owner: USER_ID.maker2, createdAt: day(6), updatedAt: day(6)},
  {id: 'vote-2', tipId: 'tip-prime', value: 1, owner: USER_ID.moderator, createdAt: day(6), updatedAt: day(6)},
  {id: 'vote-3', tipId: 'tip-prime', value: -1, owner: USER_ID.admin, createdAt: day(6), updatedAt: day(6)},
  // tip-wig: 3 x "worked"  (net +3, the "most votes" tip)
  {id: 'vote-4', tipId: 'tip-wig', value: 1, owner: USER_ID.maker2, createdAt: day(6), updatedAt: day(6)},
  {id: 'vote-5', tipId: 'tip-wig', value: 1, owner: USER_ID.moderator, createdAt: day(6), updatedAt: day(6)},
  {id: 'vote-6', tipId: 'tip-wig', value: 1, owner: USER_ID.admin, createdAt: day(6), updatedAt: day(6)},
  // store-foam: 2 x recommended, 1 x not recommended
  {id: 'vote-7', storeId: 'store-foam', value: 1, owner: USER_ID.maker2, createdAt: day(6), updatedAt: day(6)},
  {id: 'vote-8', storeId: 'store-foam', value: 1, owner: USER_ID.moderator, createdAt: day(6), updatedAt: day(6)},
  {id: 'vote-9', storeId: 'store-foam', value: -1, owner: USER_ID.admin, createdAt: day(6), updatedAt: day(6)},
]

/** "EVA foam" is sold by stores that sell foam: this links tip-prime and the foam stores. */
export const MATERIAL_MAPPINGS = [{id: 'map-eva', materialName: 'EVA foam', tagId: 'st-foam'}]

const stamp = (record: Record<string, unknown>) => ({createdAt: day(1), updatedAt: day(1), ...record})

/** Registers the browse seed for every page load of this test (`overrides` replaces a whole model, e.g. `{Tip: []}`). Call before the first `page.goto`. */
export async function seedBrowseData(page: Page, overrides: Record<string, Record<string, unknown>[]> = {}) {
  const seed = {
    TipTagCategory: [{id: 'ttc-techniques', name: 'Techniques', slug: 'techniques', sortOrder: 1}].map(stamp),
    TipTag: TIP_TAGS.map(stamp),
    StoreTagCategory: [{id: 'stc-materials', name: 'Materials', slug: 'materials', sortOrder: 1}].map(stamp),
    StoreTag: STORE_TAGS.map(stamp),
    Tip: TIPS,
    Store: STORES,
    NewsItem: NEWS,
    Comment: COMMENTS,
    Vote: VOTES,
    MaterialMapping: MATERIAL_MAPPINGS.map(stamp),
    ...overrides,
  }
  await page.addInitScript((records) => {
    window.__E2E_MOCK_SEED__ = {recordsByModel: records as never}
  }, seed)
}

/**
 * Opens `path` as `persona`. A persona switch needs the mock to be loaded first, hence the visit to `/` before it.
 */
export async function openAs(page: Page, persona: Persona, path: string) {
  if (persona !== 'guest') {
    await page.goto('/')
    await signInAsPersona(page, persona)
  }
  await page.goto(path)
}
