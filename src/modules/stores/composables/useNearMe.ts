import {computed, ref} from 'vue'
import {captureHandledError, trackEvent} from '@/plugins/sentry'
import {pc4Of} from '../utils/postcode'
import type {LatLng} from '../utils/geo'

export const NEAR_ME_RADII = [5, 10, 25, 50] as const
export type NearMeRadius = typeof NEAR_ME_RADII[number]

export type NearMeResult = 'ok' | 'denied' | 'unavailable' | 'invalid' | 'unknown'

/**
 * "Shops near me": where the visitor is, kept in MEMORY ONLY. Never written to settings, storage, cookies, the URL,
 * telemetry or the server: a reload forgets it. The position comes from the browser's own geolocation or from a typed
 * postcode, which is looked up in a table that ships with the page, so it never leaves the device either.
 */
const position = ref<LatLng | null>(null)
const source = ref<'geolocation' | 'postcode' | null>(null)
const radiusKm = ref<number>(25)

export function useNearMe() {
    const active = computed(() => position.value !== null)

    function clear() {
        position.value = null
        source.value = null
    }

    function set(next: LatLng, from: 'geolocation' | 'postcode') {
        position.value = {lat: next.lat, lng: next.lng}
        source.value = from
        trackEvent('near_me_used', {method: from})
    }

    /** Asks the browser, only when called (a click). A refusal is normal, not an error. */
    function useMyLocation(): Promise<NearMeResult> {
        if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve('unavailable')
        return new Promise<NearMeResult>(resolve => {
            navigator.geolocation.getCurrentPosition(
                found => {
                    set({lat: found.coords.latitude, lng: found.coords.longitude}, 'geolocation')
                    resolve('ok')
                },
                failure => {
                    trackEvent('near_me_denied', {reason: failure.code === failure.PERMISSION_DENIED ? 'denied' : 'unavailable'})
                    resolve(failure.code === failure.PERMISSION_DENIED ? 'denied' : 'unavailable')
                },
                {maximumAge: 0, timeout: 10000, enableHighAccuracy: false},
            )
        })
    }

    /** The first four digits of what was typed, looked up in the bundled table. */
    async function usePostcode(raw: string): Promise<NearMeResult> {
        const pc4 = pc4Of(raw)
        if (!pc4) return 'invalid'
        try {
            const {PC4_CENTROIDS} = await import('../data/pc4Centroids.generated')
            const centre = PC4_CENTROIDS[pc4]
            if (!centre) return 'unknown'
            set({lat: centre[0], lng: centre[1]}, 'postcode')
            return 'ok'
        } catch (error) {
            // Never pass what was typed: the position is not telemetry.
            captureHandledError(error, {context: 'useNearMe.usePostcode'})
            return 'unavailable'
        }
    }

    return {position, source, radiusKm, active, clear, useMyLocation, usePostcode}
}
