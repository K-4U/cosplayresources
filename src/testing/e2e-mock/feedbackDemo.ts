import {describeAddress, geocodeMock} from './locations'
import type {JsonRecord} from './state'

/**
 * Data for looking at "reports and suggested edits" (on stores) in a browser (`VITE_E2E_MOCK_DEMO=true`, see
 * `.claude/launch.json`), on top of the shop demo (`store-chain`, `store-wigs`, `store-local` of `locations.ts`).
 * Never seeded in the test runs: the e2e specs depend on `Foam Depot` being the only store.
 *
 * Stores (all owned by the demo admin): `store-closed` (closedAt), `store-site-down` (websiteDownAt),
 * `store-unpublished` (taken offline by a moderator as a duplicate of `store-chain`).
 * Open reports: `report-closed`, `report-duplicate`, `report-scam`, `report-website`, `report-other`, and `report-branch` (a shop of
 * `store-chain` that closed: the `branch_closed` reason with a `subTargetId`).
 * Open suggestions: `sugg-name`, `sugg-description`, `sugg-tags`, `sugg-outdated` (its base value no longer matches), and
 * `sugg-branch` (a missing shop of `store-chain`, field `locations`, verified: its address is in `prepared`).
 * By the demo member (the `cosplayer` user): `sugg-accepted`, `sugg-declined`, `sugg-branch-declined`, `report-dismissed` (decided, so the
 * "your report / suggestion" status lines show) and `sugg-own-open`.
 * Draft with a conflict: `Draft` `Store` / `store-site-down` (`conflictFields: ['description']`).
 */
export function demoFeedback(ids: {admin: string; moderator: string; cosplayer: string; maker: string}, stamp: string): Record<string, JsonRecord[]> {
  const minutesAgo = (minutes: number) => new Date(Date.parse(stamp) - minutes * 60_000).toISOString()
  const base = {createdAt: stamp, updatedAt: stamp}
  const at = (minutes: number) => ({createdAt: minutesAgo(minutes), updatedAt: minutesAgo(minutes)})
  const json = (value: unknown) => JSON.stringify(value)
  /** A suggested shop as the engine keeps it: the verified address as the value, the address itself as `prepared`. */
  const suggestedBranch = (postcode: string, houseNumber: number) => {
    const address = geocodeMock(postcode, houseNumber, null)!
    return {proposedValue: json(describeAddress(address)), baseValue: json(''), prepared: json(address)}
  }

  const WIGS_DESCRIPTION = 'Styled and unstyled wigs, wig caps and heat-safe fibre. Two shops where you can try them on.'
  const NEW_WIGS_DESCRIPTION = 'Styled and unstyled wigs, wig caps and heat-safe fibre. We also sell wig stands, styling tools and lace-front wigs. Both shops (Zwolle and Arnhem) let you try wigs on before you buy.'

  return {
    StoreTag: [
      {id: 'st-demo-foam', name: 'Foam', slug: 'foam', color: '#5c6b3c', categoryId: 'stc-fabrics', ...base},
    ],
    Store: [
      {
        id: 'store-closed', name: 'Verfhuis De Kleurdoos', url: 'https://example.com/kleurdoos',
        description: 'Paint, primer and brushes for props and armour.', tagIds: ['st-fabric'], priceRange: 'budget', shippingTime: 'next_day',
        shipFrom: ['eu'], paymentMethods: ['ideal'], customerServiceLanguages: ['nl'],
        owner: ids.admin, published: true, closedAt: minutesAgo(60 * 24 * 3), ...base,
      },
      {
        id: 'store-site-down', name: 'Lijmhoek', url: 'https://example.com/lijmhoek',
        description: 'Contact cement, hot glue and every other glue a prop maker needs.', tagIds: ['st-fabric'], priceRange: 'budget',
        shippingTime: 'several_days', shipFrom: ['eu'], paymentMethods: ['ideal', 'paypal'], customerServiceLanguages: ['nl', 'en'],
        owner: ids.admin, published: true, websiteDownAt: minutesAgo(60 * 5), ...base,
      },
      {
        id: 'store-unpublished', name: 'Stoffenparadijs Online', url: 'https://example.com/stoffenparadijs-online',
        description: 'The webshop of Stoffenparadijs, listed twice by accident.', tagIds: ['st-fabric'], priceRange: 'budget',
        shippingTime: 'next_day', shipFrom: ['eu'], paymentMethods: ['ideal'], customerServiceLanguages: ['nl'],
        owner: ids.admin, published: false, unpublishedReason: 'duplicate', unpublishedNote: 'This is the same shop as Stoffenparadijs. Add the webshop address there instead.',
        unpublishedAt: minutesAgo(60 * 2), duplicateOfStoreId: 'store-chain', ...base,
      },
    ],
    Report: [
      {id: 'report-closed', targetModule: 'Store', targetId: 'store-local', reason: 'closed', note: 'The shop has been empty since the summer.', status: 'open', owner: ids.maker, ...at(50)},
      {id: 'report-duplicate', targetModule: 'Store', targetId: 'store-wigs', reason: 'duplicate', relatedTargetId: 'store-chain', note: 'Same owner and same address as the other shop.', status: 'open', owner: ids.maker, ...at(40)},
      {id: 'report-scam', targetModule: 'Store', targetId: 'store-chain', reason: 'scam', note: 'Never delivered my order and does not answer e-mail.', status: 'open', owner: ids.cosplayer, ...at(30)},
      {id: 'report-website', targetModule: 'Store', targetId: 'store-chain', reason: 'website_dead', status: 'open', owner: ids.maker, ...at(20)},
      {id: 'report-other', targetModule: 'Store', targetId: 'store-wigs', reason: 'other', note: 'The opening hours on the website are wrong.', status: 'open', owner: ids.maker, ...at(10)},
      {id: 'report-branch', targetModule: 'Store', targetId: 'store-chain', reason: 'branch_closed', subTargetId: 'loc-chain-groningen', note: 'The shop on the Herestraat has closed.', status: 'open', owner: ids.maker, ...at(5)},
      {
        id: 'report-dismissed', targetModule: 'Store', targetId: 'store-wigs', reason: 'closed', note: 'I think this shop closed.', status: 'dismissed',
        decidedBy: ids.admin, decidedAt: minutesAgo(200), decisionNote: 'It is open: I was there yesterday.', owner: ids.cosplayer, ...at(300),
      },
    ],
    Suggestion: [
      {
        id: 'sugg-name', targetModule: 'Store', targetId: 'store-chain', field: 'name', proposedValue: json('Stoffenparadijs Nederland'), baseValue: json('Stoffenparadijs'),
        note: 'That is the name on their invoices.', status: 'open', owner: ids.maker, ...at(45),
      },
      {
        id: 'sugg-description', targetModule: 'Store', targetId: 'store-wigs', field: 'description', proposedValue: json(NEW_WIGS_DESCRIPTION), baseValue: json(WIGS_DESCRIPTION),
        status: 'open', owner: ids.maker, ...at(35),
      },
      {
        id: 'sugg-tags', targetModule: 'Store', targetId: 'store-1', field: 'tags', proposedValue: json(['st-fabric', 'st-demo-foam']), baseValue: json(['st-fabric']),
        status: 'open', owner: ids.cosplayer, ...at(25),
      },
      {
        // The live name is "Knutselhoek Maastricht": the store changed since this was made.
        id: 'sugg-outdated', targetModule: 'Store', targetId: 'store-local', field: 'name', proposedValue: json('Knutselhoek Maastricht BV'), baseValue: json('Knutselhoek'),
        status: 'open', owner: ids.maker, ...at(120),
      },
      {
        id: 'sugg-branch', targetModule: 'Store', targetId: 'store-chain', field: 'locations', ...suggestedBranch('4811DD', 31),
        note: 'There is a shop in Breda too.', status: 'open', owner: ids.cosplayer, ...at(12),
      },
      {
        id: 'sugg-branch-declined', targetModule: 'Store', targetId: 'store-wigs', field: 'locations', ...suggestedBranch('2011VB', 4),
        status: 'declined', declineReason: 'incorrect', decidedBy: ids.moderator, decidedAt: minutesAgo(250), owner: ids.cosplayer, ...at(280),
      },
      {
        id: 'sugg-own-open', targetModule: 'Store', targetId: 'store-local', field: 'description', proposedValue: json('A small craft shop with foam, glue, paint and tools. Open Tuesday to Saturday.'),
        baseValue: json('A small craft shop with foam, glue, paint and tools. No website: just walk in.'), status: 'open', owner: ids.cosplayer, ...at(15),
      },
      {
        id: 'sugg-accepted', targetModule: 'Store', targetId: 'store-chain', field: 'priceRange', proposedValue: json('budget'), baseValue: json('mid-range'),
        status: 'accepted', decidedBy: ids.admin, decidedAt: minutesAgo(400), owner: ids.cosplayer, ...at(500),
      },
      {
        id: 'sugg-declined', targetModule: 'Store', targetId: 'store-wigs', field: 'name', proposedValue: json('Pruiken & Co'), baseValue: json('De Pruikenwinkel'),
        status: 'declined', declineReason: 'incorrect', decidedBy: ids.admin, decidedAt: minutesAgo(380), owner: ids.cosplayer, ...at(450),
      },
    ],
    // The admin's own draft of Lijmhoek holds its own description: a suggestion changed the live description while the
    // draft kept its text, so the editor says "changed by a suggestion, your draft overrides it".
    Draft: [
      {
        entityType: 'Store', entityId: 'store-site-down', isNew: false, assetKeys: [], owner: ids.admin, conflictFields: ['description'],
        payload: json({
          url: 'https://example.com/lijmhoek', name: 'Lijmhoek',
          description: 'Glue for prop makers: contact cement, hot glue and epoxy. Our own draft text, written before the suggestion was accepted.',
          faviconUrl: '', priceRange: 'budget', tagIds: ['st-fabric'], shippingTime: 'several_days', shipFrom: ['eu'],
          paymentMethods: ['ideal', 'paypal'], customerServiceLanguages: ['nl', 'en'],
        }),
        ...base,
      },
    ],
  }
}
