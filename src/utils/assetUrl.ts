import outputs from '../../amplify_outputs.json'

// Production uses the custom domain; dev/sandbox uses the CloudFront domain from outputs.
const CDN_DOMAIN: string = import.meta.env.PROD
    ? 'cdn.cosplayresources.nl'
    : (outputs as Record<string, unknown> & { custom?: { cdnDomain?: string } }).custom?.cdnDomain ?? ''

function cleanKey(s3Key: string): string {
    return s3Key.startsWith('/') ? s3Key.slice(1) : s3Key
}

export function getAssetUrl(s3Key: string | null | undefined): string {
    if (!s3Key || !CDN_DOMAIN) return ''
    return `https://${CDN_DOMAIN}/${cleanKey(s3Key)}`
}
