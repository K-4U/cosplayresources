import {diffWords} from 'diff'

/** One stretch of a description diff: as it was and stays, only in the new text, or only in the old one. */
export interface DiffPart {
    text: string
    kind: 'same' | 'added' | 'removed'
}

/** Word-level difference of two texts (jsdiff `diffWords`: whitespace never counts as a change, it is kept as it was). */
export function wordDiff(before: string, after: string): DiffPart[] {
    return diffWords(before, after).map(change => ({
        text: change.value,
        kind: change.added ? 'added' : change.removed ? 'removed' : 'same',
    }))
}

/** What a list gained, lost and kept, each in the order it was written in (the new list for added and kept, the old one for removed). */
export function listDiff(before: readonly string[], after: readonly string[]) {
    return {
        added: after.filter(item => !before.includes(item)),
        removed: before.filter(item => !after.includes(item)),
        kept: after.filter(item => before.includes(item)),
    }
}
