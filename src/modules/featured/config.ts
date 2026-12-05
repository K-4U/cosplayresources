import {VARIANT_WIDTHS} from '@amplify/modules/featured/featured-keys'

/** Aspect ratio of the showcase frame (CSS `aspect-ratio`); feeds `--featured-frame-ratio`. Flip to '3 / 4' or '4 / 5' later. */
export const FEATURED_FRAME_RATIO = '4 / 3'

/** Where the caption is rendered: below the frame, or as an opaque bar overlaying the bottom of the photo. */
export const FEATURED_CAPTION_MODE: 'below' | 'overlay' = 'overlay'

/** Maximum number of active entries shown on the home page. */
export const FEATURED_MAX_ACTIVE = 12

/** Widths (px) of the generated WebP variants under `featured/resized/{width}/`. */
export const FEATURED_VARIANT_WIDTHS = VARIANT_WIDTHS

/** Carousel auto-advance interval in milliseconds. */
export const FEATURED_INTERVAL_MS = 6000

/** Upload limits for the admin form. */
export const FEATURED_MAX_FILE_BYTES = 15 * 1024 * 1024
export const FEATURED_MIN_WIDTH = 1200
export const FEATURED_ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
