import {backendConfig} from '@/config/backend'

/** Host serving uploaded assets for this deployment (from config.json, see src/config/backend.ts). */
export function cdnDomain(): string {
    return backendConfig.cdnDomain
}

function cleanKey(s3Key: string): string {
  return s3Key.startsWith('/') ? s3Key.slice(1) : s3Key
}

export function getAssetUrl(s3Key: string | null | undefined): string {
  const domain = cdnDomain()
  if (!s3Key || !domain) return ''
  return `https://${domain}/${cleanKey(s3Key)}`
}
