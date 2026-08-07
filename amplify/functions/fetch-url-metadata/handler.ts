import type {AppSyncResolverHandler} from 'aws-lambda';
import {captureException, withSentry} from '../../shared/sentry';

interface Arguments {
    url: string;
}

interface UrlMetadata {
    title?: string | null;
    description?: string | null;
    faviconUrl?: string | null;
}

function escapeRegex(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function decodeHTML(s: string): string {
    return s
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function extractMeta(html: string, name: string): string | null {
    const escaped = escapeRegex(name);
    const patterns = [
        new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i'),
        new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i'),
    ];
    for (const pattern of patterns) {
        const match = html.match(pattern);
        if (match?.[1]) return decodeHTML(match[1].trim());
    }
    return null;
}

function extractTitle(html: string): string | null {
    const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    return match?.[1] ? decodeHTML(match[1].trim()) : null;
}

function extractFavicon(html: string, origin: string): string {
    const patterns = [
        /<link[^>]+rel=["'][^"']*(?:shortcut )?icon[^"']*["'][^>]+href=["']([^"']+)["']/i,
        /<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*(?:shortcut )?icon[^"']*["']/i,
    ];
    for (const pattern of patterns) {
        const match = html.match(pattern);
        if (match?.[1]) {
            const href = match[1];
            if (href.startsWith('http')) return href;
            if (href.startsWith('//')) return `https:${href}`;
            if (href.startsWith('/')) return `${origin}${href}`;
            return `${origin}/${href}`;
        }
    }
    return `${origin}/favicon.ico`;
}

const rawHandler: AppSyncResolverHandler<Arguments, UrlMetadata | null> = async (event) => {
    const {url} = event.arguments;

    let origin: string;
    try {
        const parsed = new URL(url);
        if (!['http:', 'https:'].includes(parsed.protocol)) return null;
        origin = parsed.origin;
    } catch (err) {
        captureException(err, {context: 'fetch-url-metadata.urlParse'});
        return null;
    }

    try {
        const res = await fetch(url, {
            headers: {
                'User-Agent': 'CosplayResources-MetaFetcher/1.0 (+https://cosplayresources.nl)',
                'Accept': 'text/html,application/xhtml+xml',
            },
            signal: AbortSignal.timeout(10_000),
            redirect: 'follow',
        });

        if (!res.ok) {
            return {title: null, description: null, faviconUrl: `${origin}/favicon.ico`};
        }

        const contentType = res.headers.get('content-type') ?? '';
        if (!contentType.includes('text/html')) {
            return {title: null, description: null, faviconUrl: `${origin}/favicon.ico`};
        }

        // Read up to 200KB to avoid huge pages
        const reader = res.body?.getReader();
        if (!reader) return null;

        const decoder = new TextDecoder();
        let html = '';
        let totalBytes = 0;
        const maxBytes = 200_000;

        while (true) {
            const {done, value} = await reader.read();
            if (done) break;
            totalBytes += value.length;
            html += decoder.decode(value, {stream: true});
            if (totalBytes >= maxBytes) {
                await reader.cancel();
                break;
            }
        }

        const title = extractMeta(html, 'og:title') ?? extractTitle(html);
        const description = extractMeta(html, 'og:description') ?? extractMeta(html, 'description');
        const faviconUrl = extractFavicon(html, origin);

        return {title, description, faviconUrl};
    } catch (err) {
        captureException(err, {handler: 'fetch-url-metadata', url});
        console.error('Metadata fetch error:', err);
        return {title: null, description: null, faviconUrl: `${origin}/favicon.ico`};
    }
};

export const handler = withSentry(rawHandler);
