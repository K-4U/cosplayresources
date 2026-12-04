export interface LatLng {
    lat: number
    lng: number
}

const EARTH_RADIUS_KM = 6371

const toRadians = (degrees: number) => (degrees * Math.PI) / 180

/** Great-circle distance in kilometres (haversine). */
export function haversineKm(a: LatLng, b: LatLng): number {
    const dLat = toRadians(b.lat - a.lat)
    const dLng = toRadians(b.lng - a.lng)
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** The branch closest to a position, with its distance; null when there are no branches. */
export function nearestBranch<T extends LatLng>(from: LatLng, branches: readonly T[]): {branch: T; km: number} | null {
    let best: {branch: T; km: number} | null = null
    for (const branch of branches) {
        const km = haversineKm(from, branch)
        if (!best || km < best.km) best = {branch, km}
    }
    return best
}

/** "<1 km", "8 km", "23 km"; a distance as the crow flies, rounded so it never promises precision it has not got. */
export function formatKm(km: number): {under1: boolean; value: number} {
    if (km < 1) return {under1: true, value: 0}
    return {under1: false, value: km < 20 ? Math.round(km) : Math.round(km / 5) * 5}
}
