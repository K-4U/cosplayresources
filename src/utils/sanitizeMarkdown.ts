import createDOMPurify from 'dompurify'
import {EXTERNAL_IMAGE_ATTRIBUTE, isExternalImage} from '@/utils/externalImages'

/**
 * Sanitizer for user-written markdown, shared by every md-editor-v3 instance (`MdPreview` and `MdEditor`).
 *
 * markdown-it runs with `html: true`, so a member can write raw HTML in a tip, comment or news item. md-editor-v3 hands
 * the rendered HTML to its `sanitize` prop, which defaults to the identity function. Everything a reader sees therefore
 * has to pass through here.
 *
 * Allowlist, not blocklist: a tag or attribute that is not named below is dropped. No script, no event handlers
 * (`on*`), no `style` attribute or tag, no `javascript:` URLs (DOMPurify's URI check), and no frames, forms, objects or
 * embeds.
 *
 * EMBEDS: no iframe ever passes through here, and none should. A video or post link becomes a click-to-load placeholder
 * AFTER sanitizing (`utils/markdownEmbeds.ts` + `EmbedPlaceholder`), and the only iframe is built by `embedUrlFor` from a
 * known provider. Do not add `iframe` to the allowlist: an author's raw iframe must stay stripped.
 *
 * EXTERNAL IMAGES: an `<img>` that points at another site loses its `src` here (the address moves to `data-external-src`)
 * so the browser never requests it; `MarkdownRenderer` shows a click-to-load placeholder instead (`utils/externalImages.ts`).
 */

/** What markdown-it and md-editor-v3 emit for headings, lists, tables, code blocks, task lists and images. */
const ALLOWED_TAGS = [
  'a', 'abbr', 'b', 'blockquote', 'br', 'caption', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'div', 'dl', 'dt',
  'em', 'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'input', 'ins', 'kbd', 'li', 'mark',
  'ol', 'p', 'pre', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot',
  'th', 'thead', 'tr', 'u', 'ul', 'var',
  // md-editor-v3's copy button on code blocks is an inline svg icon. Shapes only: no script, foreignObject, use or style.
  'svg', 'g', 'path', 'rect', 'circle', 'line', 'polyline', 'polygon',
]

const ALLOWED_ATTR = [
  // Content
  'href', 'src', 'alt', 'title', 'width', 'height', 'loading', 'colspan', 'rowspan', 'align', 'start', 'open',
  'class', 'id', 'lang', 'dir', 'role', 'language',
  // Task list checkboxes (forced to disabled checkboxes below)
  'type', 'checked', 'disabled',
  // md-editor-v3 bookkeeping (source line, copy-button tooltip)
  'data-line', 'data-tips', 'data-is-icon',
  // Svg icon geometry
  'xmlns', 'viewBox', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'd', 'x', 'y', 'rx', 'ry',
  'cx', 'cy', 'r', 'x1', 'x2', 'y1', 'y2', 'points',
]

/** Created lazily: DOMPurify needs a `window`, which a module imported on the server or in node does not have. */
let purify: ReturnType<typeof createDOMPurify> | null = null

function getPurify() {
  if (purify) return purify

  purify = createDOMPurify(window)
  purify.addHook('afterSanitizeAttributes', (node) => {
    // A task list checkbox is the only input a reader may see, and it must stay read-only.
    if (node.nodeName === 'INPUT') {
      if (node.getAttribute('type') === 'checkbox') node.setAttribute('disabled', '')
      else node.remove()
    }
    // A link a member wrote must not hand the opened page a reference back to this one.
    if (node.nodeName === 'A' && node.hasAttribute('href')) node.setAttribute('rel', 'noopener noreferrer')
    // An image on another site is held back: the browser has nothing to fetch until the reader clicks.
    if (node.nodeName === 'IMG') {
      const src = node.getAttribute('src')
      if (src && isExternalImage(src)) {
        node.setAttribute(EXTERNAL_IMAGE_ATTRIBUTE, src)
        node.removeAttribute('src')
      }
      node.setAttribute('referrerpolicy', 'no-referrer')
    }
  })

  return purify
}

/** Pass as the `sanitize` prop of every `MdPreview` and `MdEditor`. */
export function sanitizeMarkdownHtml(html: string): string {
  return getPurify().sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: true,
    // Belt and braces: none of these is in ALLOWED_ATTR, so they stay out even if that list grows by accident.
    FORBID_ATTR: ['style', 'target', 'name', 'srcset'],
  })
}

/** Pass as the `sanitizeMermaid` prop: a mermaid diagram is an svg string, so it needs the svg profile instead. */
export async function sanitizeMermaidSvg(svg: string): Promise<string> {
  return getPurify().sanitize(svg, {USE_PROFILES: {svg: true, svgFilters: true}, FORBID_TAGS: ['style', 'foreignObject']})
}
