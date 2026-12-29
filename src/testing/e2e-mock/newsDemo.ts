import type {JsonRecord} from './state'

const DAY_MS = 24 * 60 * 60 * 1000

/** News for looking at the news page in a browser (`VITE_E2E_MOCK_DEMO=true`): a long newest item, several months, one without a summary. */
export function demoNews(ids: {admin: string; moderator: string}, stamp: string): Record<string, JsonRecord[]> {
  const daysAgo = (days: number) => new Date(new Date(stamp).getTime() - days * DAY_MS).toISOString()
  const news = (slug: string, title: string, days: number, owner: string, summary: string, content: string): JsonRecord => ({
    id: `news-${slug}`, slug, title, summary, content, published: true, owner, createdAt: daysAgo(days), updatedAt: daysAgo(days),
  })
  const comment = (id: string, newsItemId: string, content: string, days: number): JsonRecord => ({
    id, newsItemId, content, owner: ids.moderator, createdAt: daysAgo(days), updatedAt: daysAgo(days),
  })

  return {
    NewsItem: [
      news('beta-invites', 'Invites are open for the beta', 2, ids.admin, 'Bring two friends along while we are still in beta.',
        'Every member can now **invite two friends**. An invite works once and stays valid for a week, so send it to someone who is in the middle of a build.\n\n## How it works\n\n1. Open your profile\n2. Copy the invite link\n3. Send it to a friend\n\n> The beta is small on purpose: we want to hear from everyone who joins.\n\n## What we would like to know\n\n- Which stores are missing?\n- Which tips would have saved you a weekend?'),
      news('convention-season', 'Convention season guide', 5, ids.moderator, 'What to pack, what to finish early and what to leave at home.',
        'Finish the parts that need drying time **first**. Paint and glue never go faster because the train leaves tomorrow.\n\n## In your bag\n\n- Hot glue sticks\n- Safety pins\n- A spare pair of lenses'),
      news('meetup-recap', 'Community meetup recap: foam, wigs and far too much glitter', 38, ids.moderator, '',
        'We met, we sewed, we laughed. Thanks to everyone who brought a half-finished build and left with a slightly more finished one.\n\nThe next meetup is being planned.'),
      news('site-redesign', 'Site redesign launched', 45, ids.admin, 'The new look is live.', 'The **redesign** is here.\n\n## What changed\n\nEverything got warmer.'),
      news('dark-mode', 'Dark mode', 80, ids.admin, 'For late nights at the workbench.', 'Use the switch at the top of the page.'),
    ],
    Comment: [
      comment('comment-news-1', 'news-beta-invites', 'Sent mine to my sewing buddy!', 1),
      comment('comment-news-2', 'news-beta-invites', 'Can I get a third one?', 1),
      comment('comment-news-3', 'news-site-redesign', 'Love the new colours.', 44),
    ],
  }
}
