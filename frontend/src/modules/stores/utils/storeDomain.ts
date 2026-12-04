import {captureHandledError} from '@/plugins/sentry'

/** "https://www.example.com/shop" -> "example.com". Falls back to the raw value if it isn't a valid URL. */
export function storeDomain(url: string | null | undefined): string {
    if (!url) return ''

    try {
        return new URL(url).hostname.replace(/^www\./, '')
    } catch (err) {
        captureHandledError(err, {context: 'StoreView.urlParse'})
        return url
    }
}
