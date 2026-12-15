/**
 * Images in member-written markdown. An image the member uploaded lives on the site's own CDN and loads as usual. An image
 * that points at another site is never requested by itself: asking for it tells that site who is reading (address, browser,
 * page), and it can vanish at any moment. The sanitizer moves its address to `data-external-src` (so the browser has nothing
 * to fetch), and `MarkdownRenderer` shows a click-to-load placeholder in its place (`ExternalImagePlaceholder`).
 */

/** Hosts whose images load without asking: the site's own CDN. Registered once at startup (`main.ts`). */
const ownImageHosts = new Set<string>()

export function registerOwnImageHost(host: string | null | undefined): void {
  if (host) ownImageHosts.add(host.toLowerCase())
}

/** Test seam: forget the registered hosts. */
export function resetOwnImageHosts(): void {
  ownImageHosts.clear()
}

/** The hostnames a person said "always load images from" for: lowercase, valid, unique, at most 200. */
export function normalizeImageHosts(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const hosts = value.filter((host): host is string => typeof host === 'string').map(host => host.trim().toLowerCase())
  return [...new Set(hosts.filter(host => /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/.test(host)))].slice(0, 200)
}

/** The hostname of an address the author wrote (`''` when it is not an address). */
export function imageHostOf(url: string): string {
  return foreignHost(url) ?? ''
}

/** The host of an absolute `http(s):` or protocol-relative address, or `null` for anything that is not a request to another site. */
function foreignHost(src: string): string | null {
  const trimmed = src.trim()
  if (!/^(https?:)?\/\//i.test(trimmed)) return null
  try {
    return new URL(trimmed.startsWith('//') ? `https:${trimmed}` : trimmed).hostname.toLowerCase()
  } catch {
    return null
  }
}

/** True when loading `src` would make the browser contact a site other than this one and its CDN. */
export function isExternalImage(src: string): boolean {
  const host = foreignHost(src)
  return host !== null && !ownImageHosts.has(host)
}

/** The addresses of external images in markdown source: `![alt](address)` and `<img src="address">`. */
export function findExternalImages(markdown: string): string[] {
  const found: string[] = []
  for (const match of markdown.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/g)) found.push(match[1]!)
  for (const match of markdown.matchAll(/<img\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)/gi)) found.push(match[1]!)
  return [...new Set(found.filter(isExternalImage))]
}

/** The mount marker for an external image, so styles and tests can find the spot. */
export const EXTERNAL_IMAGE_ATTRIBUTE = 'data-external-src'

export interface MarkdownExternalImage {
  /** The empty element standing where the image was. */
  element: HTMLElement
  /** The address the author wrote. */
  url: string
  alt: string
}

/** Replaces every held-back external image under `root` with a mount point and returns them, in document order. */
export function mountExternalImages(root: ParentNode): MarkdownExternalImage[] {
  const found: MarkdownExternalImage[] = []
  for (const image of root.querySelectorAll<HTMLImageElement>(`img[${EXTERNAL_IMAGE_ATTRIBUTE}]`)) {
    const element = image.ownerDocument.createElement('span')
    element.setAttribute('data-image-mount', '')
    found.push({element, url: image.getAttribute(EXTERNAL_IMAGE_ATTRIBUTE) ?? '', alt: image.getAttribute('alt') ?? ''})
    image.replaceWith(element)
  }
  return found
}
