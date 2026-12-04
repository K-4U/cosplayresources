import {describe, expect, it} from 'vitest'
import {EMBED_PROVIDERS, embedUrlFor, normalizeEmbedProviderIds, providerForUrl} from '../../src/utils/embedProviders'

describe('providerForUrl', () => {
  it('knows the providers by host and sub-domain', () => {
    expect(providerForUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.id).toBe('youtube')
    expect(providerForUrl('https://youtu.be/dQw4w9WgXcQ')?.id).toBe('youtube')
    expect(providerForUrl('https://vimeo.com/76979871')?.id).toBe('vimeo')
    expect(providerForUrl('https://www.instagram.com/p/Cabc123/')?.id).toBe('instagram')
    expect(providerForUrl('https://www.tiktok.com/@maker/video/7123456789012345678')?.id).toBe('tiktok')
  })

  it('refuses look-alike hosts, other protocols and garbage', () => {
    expect(providerForUrl('https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(providerForUrl('https://notyoutube.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(providerForUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(providerForUrl('javascript:alert(1)')).toBeNull()
    expect(providerForUrl('not a url')).toBeNull()
  })
})

describe('embedUrlFor', () => {
  it('turns a YouTube page into the no-cookie embed', () => {
    const embed = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    expect(embedUrlFor('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10')).toBe(embed)
    expect(embedUrlFor('https://youtu.be/dQw4w9WgXcQ')).toBe(embed)
    expect(embedUrlFor('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe(embed)
    expect(embedUrlFor('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe(embed)
  })

  it('rejects a YouTube address without a valid id (no injection into the frame address)', () => {
    expect(embedUrlFor('https://www.youtube.com/watch?v=../../evil')).toBeNull()
    expect(embedUrlFor('https://www.youtube.com/')).toBeNull()
  })

  it('handles Vimeo, Instagram and TikTok', () => {
    expect(embedUrlFor('https://vimeo.com/76979871')).toBe('https://player.vimeo.com/video/76979871?dnt=1')
    expect(embedUrlFor('https://www.instagram.com/reel/Cabc_123-x/')).toBe('https://www.instagram.com/reel/Cabc_123-x/embed')
    expect(embedUrlFor('https://www.tiktok.com/@maker/video/7123456789012345678')).toBe('https://www.tiktok.com/embed/v2/7123456789012345678')
  })

  it('gives nothing for an unknown host or an Instagram profile page', () => {
    expect(embedUrlFor('https://example.com/video/1')).toBeNull()
    expect(embedUrlFor('https://www.instagram.com/cosplayresources.nl/')).toBeNull()
  })
})

describe('normalizeEmbedProviderIds', () => {
  it('keeps known ids once and drops everything else', () => {
    expect(normalizeEmbedProviderIds(['youtube', 'youtube', 'nope', 3, null, 'vimeo'])).toEqual(['youtube', 'vimeo'])
    expect(normalizeEmbedProviderIds('youtube')).toEqual([])
    expect(normalizeEmbedProviderIds(undefined)).toEqual([])
  })

  it('every provider id is unique', () => {
    const ids = EMBED_PROVIDERS.map(provider => provider.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
