import {embedUrlFor} from '@/utils/embedProviders'

/**
 * Embeds in rendered markdown. Runs on the DOM AFTER the sanitizer, so it only ever sees allowlisted markup (an author's
 * `<iframe>` is already gone). It never creates an iframe: it only swaps a paragraph that holds nothing but provider links
 * for empty mount points, and `MarkdownRenderer` teleports an `EmbedPlaceholder` into each. The placeholder derives the
 * only iframe address that can ever load (`embedUrlFor`) from the link, after the visitor said yes.
 *
 * What counts as an embed: a paragraph of its own (a blank line before and after) that holds one or more links, one per
 * line, and nothing else, where every link goes to a known provider address that has an embeddable form. A bare pasted
 * address and `[title](address)` both qualify; the link text becomes the title. A link inside a sentence, a link to an
 * unknown host, or a provider page that cannot be embedded (a channel, a profile) stays an ordinary link.
 */
export interface MarkdownEmbed {
  /** The empty element standing where the link was. */
  element: HTMLElement
  /** The address the author wrote. */
  url: string
  /** The link text, unless it is just the address again. */
  title?: string
}

/** The mount marker, so styles and tests can find the spot. */
export const EMBED_MOUNT_ATTRIBUTE = 'data-embed-mount'

function isBlank(node: Node): boolean {
  return node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()
}

/** The links of a paragraph that is only links (separated by line breaks), or `null` when it is anything else. */
function onlyLinks(paragraph: Element): HTMLAnchorElement[] | null {
  const links: HTMLAnchorElement[] = []
  for (const child of paragraph.childNodes) {
    if (isBlank(child) || (child instanceof Element && child.tagName === 'BR')) continue
    if (!(child instanceof HTMLAnchorElement)) return null
    links.push(child)
  }
  return links.length ? links : null
}

function embedFor(link: HTMLAnchorElement, document: Document): MarkdownEmbed | null {
  const url = link.getAttribute('href') ?? ''
  if (!embedUrlFor(url)) return null

  const text = link.textContent?.trim()
  const element = document.createElement('div')
  element.setAttribute(EMBED_MOUNT_ATTRIBUTE, '')
  return {element, url, title: text && text !== url ? text : undefined}
}

/** Replaces every embed paragraph under `root` with mount points and returns them, in document order. */
export function mountEmbeds(root: ParentNode): MarkdownEmbed[] {
  const found: MarkdownEmbed[] = []

  for (const paragraph of root.querySelectorAll('p')) {
    const links = onlyLinks(paragraph)
    if (!links) continue

    const embeds = links.map(link => embedFor(link, paragraph.ownerDocument))
    if (embeds.some(embed => !embed)) continue

    const mounts = embeds as MarkdownEmbed[]
    paragraph.replaceWith(...mounts.map(embed => embed.element))
    found.push(...mounts)
  }

  return found
}
