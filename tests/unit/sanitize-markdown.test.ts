// @vitest-environment jsdom
import {describe, expect, it} from 'vitest'
import MarkdownIt from 'markdown-it'
import {sanitizeMarkdownHtml, sanitizeMermaidSvg} from '@/utils/sanitizeMarkdown'

// Same markdown-it options md-editor-v3 uses: raw HTML is on, so a member can write it.
const md = new MarkdownIt({html: true, breaks: true, linkify: true})

/** Markdown -> HTML -> sanitizer, then parsed back so the assertions look at real elements, not strings. */
function render(markdown: string): HTMLElement {
  const root = document.createElement('div')
  root.innerHTML = sanitizeMarkdownHtml(md.render(markdown))
  return root
}

const hostile: Record<string, string> = {
  'img onerror': '<img src=x onerror="alert(1)">',
  'script tag': '<script>alert(1)</script>',
  'svg onload': '<svg onload="alert(1)"><circle r="1"/></svg>',
  'iframe': '<iframe src="https://evil.example/embed"></iframe>',
  'iframe srcdoc': '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  'object': '<object data="https://evil.example/x.swf"></object>',
  'embed': '<embed src="https://evil.example/x.swf">',
  'form': '<form action="https://evil.example"><input name="password"><button>Log in</button></form>',
  'style tag': '<style>body{display:none}</style>',
  'style attribute': '<p style="position:fixed;inset:0;background:red">cover</p>',
  'meta refresh': '<meta http-equiv="refresh" content="0;url=https://evil.example">',
  'base': '<base href="https://evil.example/">',
  'link': '<link rel="stylesheet" href="https://evil.example/x.css">',
  'javascript link': '[click](javascript:alert(1))',
  'javascript link, html': '<a href="javascript:alert(1)">click</a>',
  'javascript link, obfuscated': '<a href="jav&#x09;ascript:alert(1)">click</a>',
  'data html link': '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">click</a>',
  'vbscript link': '<a href="vbscript:msgbox(1)">click</a>',
  'javascript image': '<img src="javascript:alert(1)">',
  'details ontoggle': '<details open ontoggle="alert(1)"><summary>x</summary></details>',
  'input autofocus onfocus': '<input autofocus onfocus="alert(1)">',
  'math/mXSS': '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
  'nested mXSS': '<form><math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>',
  'xlink href': '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>',
  'svg use': '<svg><use href="https://evil.example/x.svg#a"/></svg>',
  'foreignObject': '<svg><foreignObject><iframe src="https://evil.example"></iframe></foreignObject></svg>',
}

describe('sanitizeMarkdownHtml: hostile markdown', () => {
  for (const [name, markdown] of Object.entries(hostile)) {
    it(`neutralises ${name}`, () => {
      const html = sanitizeMarkdownHtml(md.render(markdown))
      const root = document.createElement('div')
      root.innerHTML = html

      // No element a browser could run or load something from.
      expect(root.querySelector('script, iframe, object, embed, form, style, meta, base, link, foreignObject, use')).toBeNull()

      // No event handler, inline style, or script-ish URL on anything that is left.
      for (const element of root.querySelectorAll('*')) {
        for (const attribute of element.attributes) {
          expect(attribute.name, `${element.tagName}.${attribute.name}`).not.toMatch(/^on/i)
          expect(attribute.name).not.toBe('style')
          expect(attribute.name).not.toBe('srcdoc')
          expect(attribute.value.replace(/[\s\u0000-\u001f]/g, '')).not.toMatch(/^(javascript|vbscript|data:text\/html)/i)
        }
      }
    })
  }

  it('drops an input that is not a checkbox, and keeps a checkbox read-only', () => {
    const root = render('<input type="text" value="x"><input type="checkbox" checked>')
    const inputs = root.querySelectorAll('input')
    expect(inputs).toHaveLength(1)
    expect(inputs[0]!.getAttribute('type')).toBe('checkbox')
    expect(inputs[0]!.hasAttribute('disabled')).toBe(true)
  })

  it('makes a member-written link safe to open', () => {
    const link = render('[site](https://example.com)').querySelector('a')!
    expect(link.getAttribute('href')).toBe('https://example.com')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('drops srcset and target', () => {
    const root = render('<a href="https://example.com" target="_blank">x</a><img src="https://example.com/a.png" srcset="https://evil.example/b.png 2x">')
    expect(root.querySelector('a')!.hasAttribute('target')).toBe(false)
    expect(root.querySelector('img')!.hasAttribute('srcset')).toBe(false)
  })
})

describe('sanitizeMarkdownHtml: ordinary markdown survives', () => {
  it('keeps headings, emphasis, lists, quotes, code, links and images', () => {
    const root = render([
      '# Title',
      '',
      '**bold** *italic* ~~gone~~ ==not markdown-it default==',
      '',
      '- one',
      '- two',
      '',
      '1. first',
      '',
      '> quote',
      '',
      '`inline` and',
      '',
      '```js',
      'const a = 1',
      '```',
      '',
      '[link](https://example.com/page "title")',
      '',
      '![alt text](https://example.com/a.png)',
    ].join('\n'))

    expect(root.querySelector('h1')!.textContent).toBe('Title')
    expect(root.querySelector('strong')!.textContent).toBe('bold')
    expect(root.querySelector('em')!.textContent).toBe('italic')
    expect(root.querySelectorAll('ul > li')).toHaveLength(2)
    expect(root.querySelector('ol > li')!.textContent).toBe('first')
    expect(root.querySelector('blockquote')!.textContent).toContain('quote')
    expect(root.querySelector('pre > code')!.textContent).toContain('const a = 1')
    expect(root.querySelector('a')!.getAttribute('title')).toBe('title')
    // An image on another site is held back until a click (see external-images.test.ts): its address waits in a data attribute.
    expect(root.querySelector('img')!.getAttribute('data-external-src')).toBe('https://example.com/a.png')
    expect(root.querySelector('img')!.getAttribute('alt')).toBe('alt text')
  })

  it('keeps a table with alignment', () => {
    const root = render('| a | b |\n|:--|--:|\n| 1 | 2 |')
    expect(root.querySelectorAll('thead th')).toHaveLength(2)
    expect(root.querySelectorAll('tbody td')).toHaveLength(2)
  })

  it('keeps what md-editor-v3 adds around code and headings', () => {
    const html = '<h2 id="intro" data-line="0">Intro</h2>' +
        '<details class="md-editor-code" open><summary class="md-editor-code-head"><span class="md-editor-copy-button" data-tips="Copy">' +
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16"/></svg>' +
        '</span></summary><pre><code class="language-js" language="js">x</code></pre></details>'
    const root = document.createElement('div')
    root.innerHTML = sanitizeMarkdownHtml(html)

    expect(root.querySelector('h2')!.id).toBe('intro')
    expect(root.querySelector('h2')!.getAttribute('data-line')).toBe('0')
    expect(root.querySelector('details[open] > summary .md-editor-copy-button')!.getAttribute('data-tips')).toBe('Copy')
    expect(root.querySelector('svg rect')).not.toBeNull()
    expect(root.querySelector('code')!.getAttribute('class')).toBe('language-js')
  })

  it('keeps the text inside a tag it removes, except for script and style', () => {
    const root = render('<center>hello</center><script>stolen()</script><style>.a{}</style>')
    expect(root.textContent).toContain('hello')
    expect(root.textContent).not.toContain('stolen')
    expect(root.textContent).not.toContain('.a{}')
  })
})

describe('sanitizeMermaidSvg', () => {
  it('strips script, handlers and foreignObject from a diagram, keeps the drawing', async () => {
    const svg = await sanitizeMermaidSvg(
        '<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(1)</script>' +
        '<foreignObject><iframe src="https://evil.example"></iframe></foreignObject>' +
        '<g><rect width="5" height="5"/><text x="1" y="1">node</text></g></svg>',
    )
    expect(svg).toContain('<rect')
    expect(svg).toContain('node')
    expect(svg).not.toMatch(/script|onload|foreignObject|iframe/i)
  })
})
