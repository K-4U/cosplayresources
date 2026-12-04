/** The tab title: the page, then the site (`Stores · Cosplay Resources`); the home page, with no page title, is just the site. */
export function documentTitle(page: string | null | undefined, site: string): string {
  const name = page?.trim()
  return name ? `${name} · ${site}` : site
}
