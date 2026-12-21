import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {CONTACT_EMAIL, FEATURE_REQUEST_URL, INSTAGRAM_HANDLE, INSTAGRAM_URL, OPERATOR_NAME} from '@/config/legal'

export type LegalDocKey = 'privacy' | 'terms' | 'cookies' | 'about'

export interface LegalTableData {
    caption: string
    columns: string[]
    /** Every row has one cell per column; the first cell is the row header. */
    rows: string[][]
}

export interface LegalSectionData {
    title: string
    /** Shown first. */
    paragraphs: string[]
    /** A bullet list, after the paragraphs. */
    items: string[]
    table: LegalTableData | null
    /** Paragraphs after the list and table. */
    after: string[]
}

export interface LegalDocumentData {
    title: string
    intro: string
    sections: LegalSectionData[]
}

type Raw = Record<string, unknown>

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const asRecord = (value: unknown): Raw => (typeof value === 'object' && value !== null ? (value as Raw) : {})

/**
 * One legal page as plain data: reads `legal.<doc>` from `src/locales/legal.<lang>.json` and fills the facts from
 * `src/config/legal.ts` into `{operator}`, `{email}`, `{handle}`, `{instagramUrl}` and `{issuesUrl}`.
 */
export function useLegalDocument(doc: LegalDocKey) {
    const {tm, rt} = useI18n()
    const facts = {operator: OPERATOR_NAME, email: CONTACT_EMAIL, handle: INSTAGRAM_HANDLE, instagramUrl: INSTAGRAM_URL, issuesUrl: FEATURE_REQUEST_URL}

    const text = (message: unknown) => (message === undefined ? '' : rt(message as never, facts))
    const texts = (messages: unknown) => asArray(messages).map(text)

    return computed<LegalDocumentData>(() => {
        const root = asRecord(tm(`legal.${doc}`))

        return {
            title: text(root.title),
            intro: text(root.intro),
            sections: asArray(root.sections).map((raw) => {
                const section = asRecord(raw)
                const table = section.table ? asRecord(section.table) : null
                return {
                    title: text(section.title),
                    paragraphs: texts(section.paragraphs),
                    items: texts(section.items),
                    table: table
                        ? {
                            caption: text(table.caption),
                            columns: texts(table.columns),
                            rows: asArray(table.rows).map(texts),
                        }
                        : null,
                    after: texts(section.after),
                }
            }),
        }
    })
}
