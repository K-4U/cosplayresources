/**
 * The third-party sites whose embeds (video, post) can appear in a member's tip. An embed from one of them loads that
 * site's own code, which may set cookies or read storage on the visitor's device, so it only loads after the visitor
 * said yes: by clicking the placeholder (this time), or by switching the provider on under "Privacy settings"
 * (always). The choice is the `embedProviders` list of the Users module settings.
 */
export interface EmbedProvider {
  /** Stable id: what is stored in the settings. Never rename. */
  id: string
  /** Shown to people (a brand name, not translated). */
  name: string
  icon: string
  /** Hosts (and their sub-domains) this provider serves embeds from. */
  hosts: readonly string[]
  /** Where the provider explains its own cookies and data use. */
  privacyUrl: string
  /** A video fills a 16:9 frame; a post is a tall column. */
  kind: 'video' | 'post'
}

export const EMBED_PROVIDERS: readonly EmbedProvider[] = [
  {kind: 'video', id: 'youtube', name: 'YouTube', icon: 'mdi:youtube', hosts: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'], privacyUrl: 'https://policies.google.com/privacy'},
  {kind: 'video', id: 'vimeo', name: 'Vimeo', icon: 'mdi:vimeo', hosts: ['vimeo.com'], privacyUrl: 'https://vimeo.com/privacy'},
  {kind: 'post', id: 'instagram', name: 'Instagram', icon: 'mdi:instagram', hosts: ['instagram.com'], privacyUrl: 'https://privacycenter.instagram.com/policy'},
  {kind: 'post', id: 'tiktok', name: 'TikTok', icon: 'mdi:music-note', hosts: ['tiktok.com'], privacyUrl: 'https://www.tiktok.com/legal/page/eea/privacy-policy/en'},
  {kind: 'post', id: 'facebook', name: 'Facebook', icon: 'mdi:facebook', hosts: ['facebook.com', 'fb.watch'], privacyUrl: 'https://www.facebook.com/privacy/policy/'},
]

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`)
}

/** The provider an embed URL belongs to, or `null` when it is not a known one (it is then never embedded, only linked). */
export function providerForUrl(url: string): EmbedProvider | null {
  let host: string
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return null
    host = parsed.hostname.toLowerCase()
  } catch {
    return null
  }
  return EMBED_PROVIDERS.find(provider => provider.hosts.some(domain => hostMatches(host, domain))) ?? null
}

/** Stored settings are user-editable JSON: keep only ids of known providers, once each. */
export function normalizeEmbedProviderIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const known = new Set(EMBED_PROVIDERS.map(provider => provider.id))
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && known.has(id)))]
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/

/**
 * The address to put in the `iframe` for a page address of a known provider (a YouTube watch page, a Vimeo page, ...), or
 * `null` when it cannot be derived: the placeholder then only offers the link. YouTube goes through the no-cookie host
 * and Vimeo with do-not-track, which narrows what loads but does not remove the need to ask first.
 */
export function embedUrlFor(url: string): string | null {
  const provider = providerForUrl(url)
  if (!provider) return null
  const parsed = new URL(url)
  const parts = parsed.pathname.split('/').filter(Boolean)

  switch (provider.id) {
    case 'youtube': {
      const id = parsed.hostname.toLowerCase() === 'youtu.be'
        ? parts[0]
        : parts[0] === 'watch' ? parsed.searchParams.get('v') : ['embed', 'shorts', 'live'].includes(parts[0] ?? '') ? parts[1] : undefined
      return id && YOUTUBE_ID.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null
    }
    case 'vimeo': {
      const id = parts.find(part => /^\d+$/.test(part))
      return id ? `https://player.vimeo.com/video/${id}?dnt=1` : null
    }
    case 'instagram': {
      const [type, id] = parts
      return (type === 'p' || type === 'reel') && id && /^[A-Za-z0-9_-]+$/.test(id) ? `https://www.instagram.com/${type}/${id}/embed` : null
    }
    case 'tiktok': {
      const at = parts.findIndex(part => part === 'video')
      const id = at >= 0 ? parts[at + 1] : undefined
      return id && /^\d+$/.test(id) ? `https://www.tiktok.com/embed/v2/${id}` : null
    }
    case 'facebook':
      return `https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(parsed.origin + parsed.pathname)}&show_text=true`
    default:
      return null
  }
}
