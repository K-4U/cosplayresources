import {reactive} from 'vue'

/**
 * Tracks which of a set of keyed sections are collapsed. Used for both the top-level
 * filter-drawer facet sections (Tags, Skill Level, ...) and the per-category subgroups
 * inside the Tags facet. Sections are expanded by default; `collapsedByDefault` can start some
 * or all of them folded instead (it is read live, so it can follow the screen size). Only keys
 * the user explicitly toggled are tracked; `reset` forgets those.
 */
export function useCollapsibleSections(options: {collapsedByDefault?: (key: string) => boolean} = {}): {
    isCollapsed: (key: string) => boolean
    toggle: (key: string) => void
    reset: () => void
} {
    const toggled = reactive(new Set<string>())

    function isCollapsed(key: string): boolean {
        return (options.collapsedByDefault?.(key) ?? false) !== toggled.has(key)
    }

    function toggle(key: string) {
        if (toggled.has(key)) {
            toggled.delete(key)
        } else {
            toggled.add(key)
        }
    }

    function reset() {
        toggled.clear()
    }

    return {
        isCollapsed,
        toggle,
        reset,
    }
}
