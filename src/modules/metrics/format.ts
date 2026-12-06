import {getEnabledModules} from '@/modules'

/** Bytes as KB / MB / GB with one decimal (1 KB = 1024 bytes). */
export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    const units = ['KB', 'MB', 'GB', 'TB']
    let value = bytes / 1024
    let unit = 0
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024
        unit++
    }
    return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`
}

/** Change against the previous window as a percentage; null when there is nothing to compare with. */
export function changePercent(current: number, previous: number): number | null {
    if (previous === 0) return null
    return Math.round(((current - previous) / previous) * 100)
}

/** Detail page of a tracked item: the module whose CASL subject is `entityType` owns the `/<slug>/` URL space. */
export function itemPath(entityType: string, id: string): string | null {
    const module = getEnabledModules().find(m => m.key === entityType)
    return module ? `/${module.slug}/${id}` : null
}
