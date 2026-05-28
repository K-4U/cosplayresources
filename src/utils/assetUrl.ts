import outputs from '../../amplify_outputs.json'

const CDN_DOMAIN = 'cdn.cosplayresources.nl'

/**
 * Transforms an S3 asset key into the correct URL based on the environment.
 * In production, routes through the CloudFront CDN.
 * In dev/sandbox, falls back to the native S3 URL from amplify_outputs.json.
 *
 * @param s3Key - The path/key of the file inside the bucket (e.g. 'screenshots/abc123.jpg')
 */
export function getAssetUrl(s3Key: string | null | undefined): string {
    if (!s3Key) return ''

    const cleanKey = s3Key.startsWith('/') ? s3Key.slice(1) : s3Key
    const isProduction = import.meta.env.PROD

    if (isProduction) {
        return `https://${CDN_DOMAIN}/${cleanKey}`
    }

    const bucketName = (outputs as any).storage?.bucket_name
    const region = (outputs as any).storage?.aws_region

    if (!bucketName || !region) {
        console.warn('Storage outputs not found, falling back to relative path.')
        return `/${cleanKey}`
    }

    return `https://${bucketName}.s3.${region}.amazonaws.com/${cleanKey}`
}
