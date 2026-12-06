import {excerptOf} from '../../../../../src/modules/comments/excerpt';
import type {Item} from '../../shared/dynamo';

/**
 * Link previews: a chat app or social site fetching a shared tip / store / news / profile URL gets the SPA's own
 * index.html with that page's og:/twitter: tags in it (crawlers do not run JavaScript). Anything unknown, offline or failed
 * gets the site-wide tags that are already in index.html, so the page itself always loads.
 * Spec: brainstorms/2026-12-06-social-link-previews.md.
 */

export const SITE_NAME = 'Cosplay Resources';
export const SITE_TAGLINE = 'Vind betrouwbare cosplaywinkels en knutseltips, gecheckt door de community.';
export const DESCRIPTION_MAX = 160;
/** How long a lookup may take before the page is served with the site-wide tags. */
export const LOOKUP_TIMEOUT_MS = 1000;
/** How long the fetched index.html is reused (a deploy changes its asset hashes). */
export const TEMPLATE_TTL_MS = 60_000;
export const CACHE_CONTROL = 'public, max-age=60';

/** The block in index.html that is replaced; the site-wide tags sit between these markers. */
export const START_MARKER = '<!-- link-preview:start -->';
export const END_MARKER = '<!-- link-preview:end -->';

export type PreviewKind = 'tip' | 'store' | 'news' | 'profile';

export interface PreviewRoute {
    kind: PreviewKind;
    key: string;
}

export interface PreviewMeta {
    title: string;
    description: string;
    image: string;
    /** `summary_large_image` for a real page picture, `summary` (small square) for the logo or an avatar. */
    largeImage: boolean;
    url: string;
    type: 'website' | 'article' | 'profile';
}

export interface Origins {
    /** Where the site is served, e.g. https://www.cosplayresources.nl */
    site: string;
    /** Where stored images are served, e.g. https://cdn.cosplayresources.nl */
    cdn: string;
}

const ROUTES: Record<string, PreviewKind> = {tips: 'tip', stores: 'store', news: 'news', profile: 'profile'};
/** Static pages under the same prefixes (`/tips/add`), not items. */
const NOT_ITEMS = new Set(['add']);

/** `/tips/<id>`, `/stores/<id>`, `/news/<id>`, `/profile/<username>` (an optional leading `@`); anything else is undefined. */
export function parseRoute(path: string): PreviewRoute | undefined {
    const match = /^\/([a-z]+)\/([^/]+)\/?$/.exec(path);
    if (!match) return undefined;
    const kind = ROUTES[match[1]];
    if (!kind) return undefined;
    let key: string;
    try {
        key = decodeURIComponent(match[2]);
    }
    catch {
        return undefined;
    }
    if (kind === 'profile') key = key.replace(/^@+/, '');
    if (!key || NOT_ITEMS.has(key) || key.length > 128) return undefined;
    return {kind, key};
}

/** Reads one item for a route; undefined when it does not exist. */
export interface Lookup {
    tip(id: string): Promise<Item | undefined>;
    store(id: string): Promise<Item | undefined>;
    news(id: string): Promise<Item | undefined>;
    profile(username: string): Promise<Item | undefined>;
}

const isLive = (item: Item) => item.published === true && !item.deletedAt;

function imageUrl(key: unknown, cdn: string): string | undefined {
    if (typeof key !== 'string' || !key.trim()) return undefined;
    // Crawlers do not render SVG (the default avatars are SVG).
    if (/\.svg$/i.test(key)) return undefined;
    return `${cdn}/${key.replace(/^\/+/, '')}`;
}

const titled = (title: string) => `${title} · ${SITE_NAME}`;

/** The tags for one item, or undefined when it may not be previewed (missing, offline, deleted). */
export function metaForItem(route: PreviewRoute, item: Item | undefined, path: string, origins: Origins): PreviewMeta | undefined {
    if (!item) return undefined;
    const url = `${origins.site}${path}`;
    const logo = `${origins.site}/pwa-512x512.png`;
    const withImage = (image: string | undefined) => image ? {image, largeImage: true} : {image: logo, largeImage: false};

    switch (route.kind) {
        case 'tip': {
            if (!isLive(item) || !item.title) return undefined;
            const first = Array.isArray(item.imageKeys) ? item.imageKeys.find((key: unknown) => typeof key === 'string' && key) : undefined;
            return {
                title: titled(item.title), description: excerptOf(item.content, DESCRIPTION_MAX) || SITE_TAGLINE,
                ...withImage(imageUrl(first, origins.cdn)), url, type: 'article',
            };
        }
        case 'store': {
            if (!isLive(item) || !item.name) return undefined;
            return {
                title: titled(item.name), description: excerptOf(item.description, DESCRIPTION_MAX) || SITE_TAGLINE,
                ...withImage(imageUrl(item.screenshotKey, origins.cdn)), url, type: 'website',
            };
        }
        case 'news': {
            if (item.published !== true || !item.title) return undefined;
            return {
                title: titled(item.title), description: excerptOf(item.summary || item.content, DESCRIPTION_MAX) || SITE_TAGLINE,
                image: logo, largeImage: false, url, type: 'article',
            };
        }
        case 'profile': {
            const name = item.nickname || item.username;
            if (!name) return undefined;
            return {
                title: titled(name), description: excerptOf(item.bio, DESCRIPTION_MAX) || `${name} op ${SITE_NAME}`,
                image: imageUrl(item.profilePic, origins.cdn) ?? logo, largeImage: false, url, type: 'profile',
            };
        }
    }
}

export function escapeHtml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** The `<title>` plus every meta tag of one page. */
export function renderTags(meta: PreviewMeta): string {
    const tags: [string, string, string][] = [
        ['name', 'description', meta.description],
        ['property', 'og:site_name', SITE_NAME],
        ['property', 'og:locale', 'nl_NL'],
        ['property', 'og:type', meta.type],
        ['property', 'og:title', meta.title],
        ['property', 'og:description', meta.description],
        ['property', 'og:url', meta.url],
        ['property', 'og:image', meta.image],
        ['name', 'twitter:card', meta.largeImage ? 'summary_large_image' : 'summary'],
        ['name', 'twitter:title', meta.title],
        ['name', 'twitter:description', meta.description],
        ['name', 'twitter:image', meta.image],
    ];
    return [
        `<title>${escapeHtml(meta.title)}</title>`,
        ...tags.map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`),
    ].join('\n    ');
}

/** Replaces the marked block of index.html; the html is returned unchanged when the markers are missing. */
export function injectTags(html: string, tags: string): string {
    const start = html.indexOf(START_MARKER);
    const end = start < 0 ? -1 : html.indexOf(END_MARKER, start);
    if (end < 0) return html;
    return `${html.slice(0, start + START_MARKER.length)}\n    ${tags}\n    ${html.slice(end)}`;
}

export interface PreviewResponse {
    statusCode: number;
    headers: Record<string, string>;
    body: string;
}

export interface LinkPreviewDeps {
    lookup: Lookup;
    /** The built index.html of the site (throws on failure). */
    fetchTemplate(): Promise<string>;
    origins: Origins;
    report(error: unknown, extra?: Record<string, unknown>): void;
    now?: () => number;
    lookupTimeoutMs?: number;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`link preview lookup took longer than ${ms} ms`)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** One request: the page's HTML with its own tags, or with the site-wide tags when anything is off. */
export function createLinkPreview(deps: LinkPreviewDeps) {
    const now = deps.now ?? Date.now;
    let template: { html: string; at: number } | undefined;

    async function loadTemplate(): Promise<string> {
        if (template && now() - template.at < TEMPLATE_TTL_MS) return template.html;
        try {
            template = {html: await deps.fetchTemplate(), at: now()};
        }
        catch (error) {
            // A stale copy beats no page at all.
            if (!template) throw error;
            deps.report(error, {step: 'fetchTemplate', stale: true});
        }
        return template.html;
    }

    async function metaFor(path: string): Promise<PreviewMeta | undefined> {
        const route = parseRoute(path);
        if (!route) return undefined;
        try {
            const item = await withTimeout(deps.lookup[route.kind](route.key), deps.lookupTimeoutMs ?? LOOKUP_TIMEOUT_MS);
            return metaForItem(route, item, path, deps.origins);
        }
        catch (error) {
            deps.report(error, {step: 'lookup', path});
            return undefined;
        }
    }

    return async function render(path: string): Promise<PreviewResponse> {
        const [html, meta] = await Promise.all([loadTemplate(), metaFor(path)]);
        return {
            statusCode: 200,
            headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': CACHE_CONTROL},
            body: meta ? injectTags(html, renderTags(meta)) : html,
        };
    };
}
