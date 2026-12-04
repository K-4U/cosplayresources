import {captureHandledError} from '@/plugins/sentry'

export interface SocialLinks {
  instagram?: string
  facebook?: string
  tiktok?: string
  bluesky?: string
  mastodon?: string
  discord?: string
}

/** Parses `Profile.socialLinks` (AWSJSON: a JSON string, or an already-parsed object) into a plain object. */
export function parseSocialLinks(value: unknown): SocialLinks {
  if (!value) return {}
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as SocialLinks
      return typeof parsed === 'object' && parsed !== null ? parsed : {}
    } catch (err) {
      captureHandledError(err, {context: 'ProfileSocialLinks.parseSocialLinks'})
      return {}
    }
  }
  return typeof value === 'object' && value !== null ? value as SocialLinks : {}
}
