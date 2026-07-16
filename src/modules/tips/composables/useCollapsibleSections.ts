import {reactive} from 'vue'

/**
 * Tracks which of a set of keyed sections are collapsed. Used for both the top-level
 * filter-drawer facet sections (Tags, Skill Level, ...) and the per-category subgroups
 * inside the Tags facet. Sections are expanded by default — only keys explicitly toggled
 * closed are tracked.
 */
export function useCollapsibleSections(): {
    isCollapsed: (key: string) => boolean
    toggle: (key: string) => void
} {
    const collapsed = reactive(new Set<string>())

    function isCollapsed(key: string): boolean {
        return collapsed.has(key)
    }

    function toggle(key: string) {
        if (collapsed.has(key)) {
            collapsed.delete(key)
        } else {
            collapsed.add(key)
        }
    }

    return {
        isCollapsed,
        toggle,
    }
}
