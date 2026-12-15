// @vitest-environment jsdom
import {beforeEach, describe, expect, it} from 'vitest'
import MarkdownIt from 'markdown-it'
import {sanitizeMarkdownHtml} from '@/utils/sanitizeMarkdown'
import {findExternalImages, imageHostOf, isExternalImage, mountExternalImages, normalizeImageHosts, registerOwnImageHost, resetOwnImageHosts} from '@/utils/externalImages'

const md = new MarkdownIt({html: true, breaks: true, linkify: true})

function render(markdown: string): HTMLElement {
  const root = document.createElement('div')
  root.innerHTML = sanitizeMarkdownHtml(md.render(markdown))
  return root
}

beforeEach(() => {
  resetOwnImageHosts()
  registerOwnImageHost('cdn.cosplayresources.nl')
})

describe('isExternalImage', () => {
  it('treats the site CDN, relative paths and data addresses as the site’s own', () => {
    expect(isExternalImage('https://cdn.cosplayresources.nl/public/tips/images/a/b.webp')).toBe(false)
    expect(isExternalImage('https://CDN.cosplayresources.nl/x.png')).toBe(false)
    expect(isExternalImage('/images/local.png')).toBe(false)
    expect(isExternalImage('data:image/png;base64,AAAA')).toBe(false)
  })

  it('treats every other host as external, also lookalikes and protocol-relative addresses', () => {
    expect(isExternalImage('https://example.com/a.png')).toBe(true)
    expect(isExternalImage('http://example.com/a.png')).toBe(true)
    expect(isExternalImage('//example.com/a.png')).toBe(true)
    expect(isExternalImage('https://cdn.cosplayresources.nl.evil.example/a.png')).toBe(true)
    expect(isExternalImage('https://evil.example/cdn.cosplayresources.nl/a.png')).toBe(true)
  })
})

describe('sanitizer: external images', () => {
  it('holds an external image back: no src for the browser to fetch, the address kept for the placeholder', () => {
    const image = render('![a cat](https://example.com/cat.png)').querySelector('img')!
    expect(image.hasAttribute('src')).toBe(false)
    expect(image.getAttribute('data-external-src')).toBe('https://example.com/cat.png')
    expect(image.getAttribute('alt')).toBe('a cat')
  })

  it('holds back a raw <img> too', () => {
    const image = render('<img src="https://example.com/cat.png" alt="x">').querySelector('img')!
    expect(image.hasAttribute('src')).toBe(false)
    expect(image.getAttribute('data-external-src')).toBe('https://example.com/cat.png')
  })

  it('leaves an uploaded image alone', () => {
    const image = render('![ok](https://cdn.cosplayresources.nl/public/tips/images/a/b.webp)').querySelector('img')!
    expect(image.getAttribute('src')).toBe('https://cdn.cosplayresources.nl/public/tips/images/a/b.webp')
    expect(image.hasAttribute('data-external-src')).toBe(false)
  })

  it('never sends a referrer with an image', () => {
    const image = render('![ok](https://cdn.cosplayresources.nl/a.webp)').querySelector('img')!
    expect(image.getAttribute('referrerpolicy')).toBe('no-referrer')
  })

  it('does not let an author plant the marker themselves', () => {
    const image = render('<img data-external-src="https://example.com/x.png" src="https://cdn.cosplayresources.nl/a.webp">').querySelector('img')!
    expect(image.hasAttribute('data-external-src')).toBe(false)
  })
})

describe('mountExternalImages', () => {
  it('swaps each held-back image for a mount point and reports its address and alt text', () => {
    const root = render('![one](https://example.com/1.png)\n\n![two](https://cdn.cosplayresources.nl/2.webp)\n\n![three](https://other.example/3.png)')
    const mounted = mountExternalImages(root)

    expect(mounted.map(image => [image.url, image.alt])).toEqual([['https://example.com/1.png', 'one'], ['https://other.example/3.png', 'three']])
    expect(root.querySelectorAll('[data-image-mount]')).toHaveLength(2)
    expect(root.querySelectorAll('img')).toHaveLength(1)
  })
})

describe('findExternalImages (the editor warning)', () => {
  it('finds markdown and html images on other sites, once each', () => {
    const found = findExternalImages([
      '![a](https://example.com/a.png)',
      '![a again](https://example.com/a.png)',
      '![own](https://cdn.cosplayresources.nl/b.webp)',
      '<img src="https://other.example/c.png" alt="c">',
      '[a link](https://example.com/page)',
    ].join('\n'))
    expect(found).toEqual(['https://example.com/a.png', 'https://other.example/c.png'])
  })

  it('finds nothing in text without images', () => {
    expect(findExternalImages('Just words and a [link](https://example.com).')).toEqual([])
  })
})

describe('always-load image hosts', () => {
  it('keeps only valid, lowercase, unique hostnames', () => {
    expect(normalizeImageHosts(['Imgur.com', 'imgur.com', ' i.imgur.com ', 'not a host', '', 5, 'a/b'])).toEqual(['imgur.com', 'i.imgur.com'])
    expect(normalizeImageHosts('imgur.com')).toEqual([])
  })

  it('reads the host of an address the author wrote', () => {
    expect(imageHostOf('https://I.Imgur.com/x.png')).toBe('i.imgur.com')
    expect(imageHostOf('//cdn.example/x.png')).toBe('cdn.example')
    expect(imageHostOf('/relative.png')).toBe('')
  })
})
