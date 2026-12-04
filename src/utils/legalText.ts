import {CONTACT_EMAIL} from '@/config/legal'

export type LegalTextSegment =
    | { kind: 'text'; text: string }
    | { kind: 'link'; text: string; href: string }

const LINK = /\[([^\]]+)]\(([^)\s]+)\)/g

/**
 * Splits a legal message into plain text and links. Two things become links:
 * - `[label](target)`: a site path (`/cookies`), `https://...` or `mailto:...` address;
 * - the contact email address, wherever it appears, as a `mailto:` link.
 */
export function parseLegalText(message: string): LegalTextSegment[] {
    const segments: LegalTextSegment[] = []
    let cursor = 0

    for (const match of message.matchAll(LINK)) {
        pushWithEmail(segments, message.slice(cursor, match.index))
        segments.push({kind: 'link', text: match[1]!, href: match[2]!})
        cursor = match.index + match[0].length
    }
    pushWithEmail(segments, message.slice(cursor))

    return segments
}

function pushWithEmail(segments: LegalTextSegment[], text: string) {
    if (!text) return
    const parts = text.split(CONTACT_EMAIL)
    parts.forEach((part, index) => {
        if (part) segments.push({kind: 'text', text: part})
        if (index < parts.length - 1) {
            segments.push({kind: 'link', text: CONTACT_EMAIL, href: `mailto:${CONTACT_EMAIL}`})
        }
    })
}
