const STORAGE_KEY = 'seenNewsIds'
const MAX_REMEMBERED = 50
const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

function read(): string[] {
    try {
        const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
        return Array.isArray(parsed) ? parsed : []
    } catch {
        return []
    }
}

/** Remembers, per browser, which news items were opened; the "Nieuw" badge is for items under 7 days old that were not. */
export function useSeenNews() {
    function markSeen(id: string) {
        const ids = read()
        if (ids.includes(id)) return
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids, id].slice(-MAX_REMEMBERED)))
        } catch {
            // Storage unavailable (private mode, quota): the badge just stays.
        }
    }

    function isNew(item: { id: string; createdAt?: string | null }) {
        if (!item.createdAt) return false
        const age = Date.now() - new Date(item.createdAt).getTime()
        return age < NEW_WINDOW_MS && !read().includes(item.id)
    }

    return {markSeen, isNew}
}
