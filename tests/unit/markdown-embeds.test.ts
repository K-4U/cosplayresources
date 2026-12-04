// @vitest-environment jsdom
import {describe, expect, it} from 'vitest'
import MarkdownIt from 'markdown-it'
import {sanitizeMarkdownHtml} from '@/utils/sanitizeMarkdown'
import {EMBED_MOUNT_ATTRIBUTE, mountEmbeds} from '@/utils/markdownEmbeds'

// Same markdown-it options md-editor-v3 uses (see sanitize-markdown.test.ts).
const md = new MarkdownIt({html: true, breaks: true, linkify: true})

/** Markdown -> HTML -> sanitizer -> embed mapping: the order the renderer runs them in. */
function render(markdown: string) {
  const root = document.createElement('div')
  root.innerHTML = sanitizeMarkdownHtml(md.render(markdown))
  const embeds = mountEmbeds(root)
  return {root, embeds}
}

const YOUTUBE = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'

describe('mountEmbeds', () => {
  it('maps a provider address on its own line to a mount point, without a title', () => {
    const {root, embeds} = render(`Intro\n\n${YOUTUBE}\n\nOutro`)

    expect(embeds).toHaveLength(1)
    expect(embeds[0]).toMatchObject({url: YOUTUBE, title: undefined})
    expect(root.querySelectorAll(`[${EMBED_MOUNT_ATTRIBUTE}]`)).toHaveLength(1)
    expect(root.querySelector('a')).toBeNull()
    expect(root.textContent).toContain('Intro')
    expect(root.textContent).toContain('Outro')
  })

  it('uses the link text as title', () => {
    const {embeds} = render(`[Wig styling walkthrough](${YOUTUBE})`)
    expect(embeds).toEqual([expect.objectContaining({url: YOUTUBE, title: 'Wig styling walkthrough'})])
  })

  it.each([
    ['youtube short link', 'https://youtu.be/dQw4w9WgXcQ'],
    ['vimeo', 'https://vimeo.com/123456789'],
    ['instagram post', 'https://www.instagram.com/p/Cabc123_x/'],
    ['tiktok video', 'https://www.tiktok.com/@maker/video/7234567890123456789'],
    ['facebook post', 'https://www.facebook.com/someone/posts/12345'],
  ])('maps %s', (_name, url) => {
    expect(render(url).embeds).toEqual([expect.objectContaining({url})])
  })

  it('maps several provider links, one per line, in document order', () => {
    const {embeds} = render(`${YOUTUBE}\nhttps://vimeo.com/123456789`)
    expect(embeds.map(embed => embed.url)).toEqual([YOUTUBE, 'https://vimeo.com/123456789'])
  })

  it('leaves a link inside a sentence as a link', () => {
    const {root, embeds} = render(`Watch ${YOUTUBE} before you start.`)
    expect(embeds).toHaveLength(0)
    expect(root.querySelector('a')?.getAttribute('href')).toBe(YOUTUBE)
  })

  it('leaves a link to an unknown host as a link', () => {
    const {root, embeds} = render('https://example.com/watch?v=dQw4w9WgXcQ')
    expect(embeds).toHaveLength(0)
    expect(root.querySelector('a')).not.toBeNull()
  })

  it('leaves a lookalike host as a link', () => {
    const {embeds} = render('https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ')
    expect(embeds).toHaveLength(0)
  })

  it('leaves a provider page without an embeddable form as a link', () => {
    const {root, embeds} = render('https://www.youtube.com/@somechannel')
    expect(embeds).toHaveLength(0)
    expect(root.querySelector('a')).not.toBeNull()
  })

  it('leaves a paragraph alone when one of its links is not an embed', () => {
    const {root, embeds} = render(`${YOUTUBE}\nhttps://example.com`)
    expect(embeds).toHaveLength(0)
    expect(root.querySelectorAll('a')).toHaveLength(2)
  })

  it('leaves a non-https provider address as a link', () => {
    expect(render('http://www.youtube.com/watch?v=dQw4w9WgXcQ').embeds).toHaveLength(0)
  })

  it('never produces an iframe or a provider address in the DOM', () => {
    const {root} = render(`${YOUTUBE}\n\n[Reel](https://www.instagram.com/reel/Cabc123_x/)`)
    expect(root.querySelector('iframe')).toBeNull()
    expect(root.innerHTML).not.toMatch(/youtube|instagram/i)
  })

  it('keeps an author iframe stripped and does not turn it into an embed', () => {
    const {root, embeds} = render('<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>\n\n<iframe src="https://evil.example/x"></iframe>')
    expect(embeds).toHaveLength(0)
    expect(root.querySelector('iframe')).toBeNull()
  })

  it('is a no-op the second time (the paragraphs are gone)', () => {
    const {root} = render(YOUTUBE)
    expect(mountEmbeds(root)).toHaveLength(0)
    expect(root.querySelectorAll(`[${EMBED_MOUNT_ATTRIBUTE}]`)).toHaveLength(1)
  })
})
