import {computed, reactive, ref, shallowRef} from 'vue'
import {useI18n} from 'vue-i18n'
import type {FeaturedCreditInput, FeaturedEntryInput} from '@/modules/featured/composables/useFeaturedAdmin'
import type {FeaturedCosplayRecord, FeaturedCreditRecord} from '@/modules/featured/types'
import {normalizeInstagramHandle, normalizeInstagramPostUrl} from '@/utils/featured'
import {validateFeaturedFile} from '@/utils/featuredUpload'
import type {FeaturedFileError} from '@/utils/featuredUpload'

export type CreditMode = 'member' | 'free'

/** Both value sets are kept while editing; only the set of the selected mode is saved. */
export interface CreditDraft {
    mode: CreditMode
    /** Member: Cognito sub of the picked profile. */
    userId: string
    /** Member: display name snapshot (nickname, then username). */
    memberName: string
    /** Member: optional Instagram override. */
    memberInstagram: string
    /** Not a member: free-text name and Instagram handle. */
    name: string
    instagram: string
}

export interface FeaturedFormValues {
    altText: string
    character: string
    event: string
    year: string
    instagramPostUrl: string
    active: boolean
    cosplayer: CreditDraft
    photographer: CreditDraft
}

export type FeaturedFieldId =
    | 'photo'
    | 'altText'
    | 'year'
    | 'instagramPostUrl'
    | 'cosplayerMember'
    | 'cosplayerName'
    | 'cosplayerInstagram'
    | 'photographerMember'
    | 'photographerName'
    | 'photographerInstagram'

/** DOM id of the focusable control of each field (used by the error summary links). */
export const FEATURED_FIELD_DOM_IDS: Record<FeaturedFieldId, string> = {
    photo: 'featured-photo',
    altText: 'featured-alt-text',
    year: 'featured-year',
    instagramPostUrl: 'featured-instagram-post-url',
    cosplayerMember: 'featured-cosplayer-member',
    cosplayerName: 'featured-cosplayer-name',
    cosplayerInstagram: 'featured-cosplayer-instagram',
    photographerMember: 'featured-photographer-member',
    photographerName: 'featured-photographer-name',
    photographerInstagram: 'featured-photographer-instagram',
}

export interface FeaturedFormProblem {
    field: FeaturedFieldId
    message: string
}

export const emptyCreditDraft = (): CreditDraft => ({
    mode: 'member',
    userId: '',
    memberName: '',
    memberInstagram: '',
    name: '',
    instagram: '',
})

export function creditDraftFromRecord(credit?: FeaturedCreditRecord | null): CreditDraft {
    const draft = emptyCreditDraft()
    if (!credit) return draft
    if (credit.userId) {
        draft.userId = credit.userId
        draft.memberName = credit.name ?? ''
        draft.memberInstagram = credit.instagram ?? ''
    } else {
        draft.mode = 'free'
        draft.name = credit.name ?? ''
        draft.instagram = credit.instagram ?? ''
    }
    return draft
}

/** The credit to store, or null when the selected mode holds no value (e.g. an unset photographer). */
export function creditDraftToInput(draft: CreditDraft): FeaturedCreditInput | null {
    if (draft.mode === 'member') {
        if (!draft.userId) return null
        return {
            userId: draft.userId,
            name: draft.memberName.trim() || null,
            instagram: normalizeInstagramHandle(draft.memberInstagram) || null,
        }
    }
    const name = draft.name.trim()
    if (!name) return null
    return {userId: null, name, instagram: normalizeInstagramHandle(draft.instagram) || null}
}

/** True when either mode of the draft holds any value (drives the "Remove photographer" button). */
export const creditDraftHasValues = (draft: CreditDraft): boolean =>
    Boolean(draft.userId || draft.name.trim() || draft.instagram.trim() || draft.memberInstagram.trim())

function initialValues(entry?: FeaturedCosplayRecord | null): FeaturedFormValues {
    return {
        altText: entry?.altText ?? '',
        character: entry?.character ?? '',
        event: entry?.event ?? '',
        year: entry?.year != null ? String(entry.year) : '',
        instagramPostUrl: entry?.instagramPostUrl ?? '',
        active: entry?.active ?? false,
        cosplayer: creditDraftFromRecord(entry?.cosplayer),
        photographer: creditDraftFromRecord(entry?.photographer),
    }
}

/**
 * Form state, validation and dirty tracking of the featured-photo form. Errors are only filled in by
 * `validate()` (submit, then live while the user corrects them); photo errors appear on selection.
 */
export function useFeaturedForm(entry?: FeaturedCosplayRecord | null) {
    const {t} = useI18n()
    const values = reactive<FeaturedFormValues>(initialValues(entry))
    const file = shallowRef<File | null>(null)
    const fileError = ref<FeaturedFileError | null>(null)
    const errors = ref<Partial<Record<FeaturedFieldId, string>>>({})
    const problems = ref<FeaturedFormProblem[]>([])

    const snapshot = () => JSON.stringify(values)
    // A ref, so `dirty` re-evaluates when the form is marked as saved (a plain variable would leave it stale).
    const baseline = ref(snapshot())
    const dirty = computed(() => file.value !== null || snapshot() !== baseline.value)

    /** Treat the current values (and no pending file) as saved. */
    function markSaved() {
        file.value = null
        baseline.value = snapshot()
    }

    /** Validates and applies a newly chosen file. Invalid files are rejected and announced. */
    async function selectFile(candidate: File | null): Promise<void> {
        fileError.value = null
        if (!candidate) {
            file.value = null
            return
        }
        const problem = await validateFeaturedFile(candidate)
        if (problem) {
            file.value = null
            fileError.value = problem
            return
        }
        file.value = candidate
    }

    const photoErrorMessage = computed(() => fileError.value ? t(`featured.admin.form.photo.errors.${fileError.value}`) : '')

    function creditProblems(who: 'cosplayer' | 'photographer', optional: boolean): FeaturedFormProblem[] {
        const draft = values[who]
        const found: FeaturedFormProblem[] = []
        const field = (suffix: 'Member' | 'Name' | 'Instagram') => `${who}${suffix}` as FeaturedFieldId
        if (draft.mode === 'member') {
            if (!draft.userId && !optional) {
                found.push({field: field('Member'), message: t('featured.admin.form.credit.member.required')})
            }
            if (draft.userId && draft.memberInstagram.trim() && !normalizeInstagramHandle(draft.memberInstagram)) {
                found.push({field: field('Instagram'), message: t('featured.admin.form.credit.instagram.invalid')})
            }
            return found
        }
        const hasContent = Boolean(draft.name.trim() || draft.instagram.trim())
        if (!draft.name.trim() && (!optional || hasContent)) {
            found.push({field: field('Name'), message: t('featured.admin.form.credit.name.required')})
        }
        if (draft.instagram.trim() && !normalizeInstagramHandle(draft.instagram)) {
            found.push({field: field('Instagram'), message: t('featured.admin.form.credit.instagram.invalid')})
        }
        return found
    }

    /**
     * Validates every field; fills `errors`/`problems` (in page order) and returns the problems.
     * `photoRequired` defaults to "this is a new entry"; pass false once the entry exists.
     */
    function validate({photoRequired = !entry}: { photoRequired?: boolean } = {}): FeaturedFormProblem[] {
        const found: FeaturedFormProblem[] = []
        if (fileError.value) found.push({field: 'photo', message: photoErrorMessage.value})
        else if (photoRequired && !file.value) found.push({field: 'photo', message: t('featured.admin.form.photo.required')})

        if (!values.altText.trim()) found.push({field: 'altText', message: t('featured.admin.form.altText.required')})

        const year = values.year.trim()
        if (year) {
            const parsed = Number(year)
            const valid = /^\d{4}$/.test(year) && parsed >= 1900 && parsed <= new Date().getFullYear() + 1
            if (!valid) found.push({field: 'year', message: t('featured.admin.form.year.invalid')})
        }
        if (values.instagramPostUrl.trim() && !normalizeInstagramPostUrl(values.instagramPostUrl)) {
            found.push({field: 'instagramPostUrl', message: t('featured.admin.form.instagramPostUrl.invalid')})
        }
        found.push(...creditProblems('cosplayer', false), ...creditProblems('photographer', true))

        problems.value = found
        errors.value = Object.fromEntries(found.map(problem => [problem.field, problem.message]))
        return found
    }

    /** The persisted fields; call after `validate()` returned no problems. */
    function toInput(): FeaturedEntryInput {
        const year = values.year.trim()
        return {
            altText: values.altText.trim(),
            character: values.character.trim() || null,
            event: values.event.trim() || null,
            year: year ? Number(year) : null,
            instagramPostUrl: normalizeInstagramPostUrl(values.instagramPostUrl) || null,
            cosplayer: creditDraftToInput(values.cosplayer) ?? {},
            photographer: creditDraftToInput(values.photographer),
        }
    }

    function removePhotographer() {
        Object.assign(values.photographer, emptyCreditDraft())
    }

    return {
        values,
        file,
        fileError,
        errors,
        problems,
        dirty,
        photoErrorMessage,
        selectFile,
        validate,
        toInput,
        markSaved,
        removePhotographer,
    }
}
