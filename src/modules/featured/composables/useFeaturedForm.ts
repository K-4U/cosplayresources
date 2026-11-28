import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {toTypedSchema} from '@vee-validate/zod'
import {useForm} from 'vee-validate'
import {z} from 'zod'
import type {FeaturedCreditInput, FeaturedEntryInput} from '@/modules/featured/composables/useFeaturedAdmin'
import type {FeaturedCosplayRecord, FeaturedCreditRecord} from '@/modules/featured/types'
import {normalizeInstagramHandle, normalizeInstagramPostUrl} from '@/utils/featured'
import {validateFeaturedFile} from '@/utils/featuredUpload'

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

interface FeaturedFormValues {
    /** The newly chosen, already accepted file; null while there is none. */
    photo: File | null
    altText: string
    character: string
    event: string
    year: string
    instagramPostUrl: string
    active: boolean
    cosplayer: CreditDraft
    photographer: CreditDraft
}

export type CreditRole = 'cosplayer' | 'photographer'

/** Form paths that can carry an error; credit paths are `<role>.<CreditDraft key>`. */
export type FeaturedFieldId =
    | 'photo'
    | 'altText'
    | 'year'
    | 'instagramPostUrl'
    | `${CreditRole}.${'userId' | 'name' | 'memberInstagram' | 'instagram'}`

/** DOM id of the focusable control of each field, in page order (used by the error summary). */
export const FEATURED_FIELD_DOM_IDS: Record<FeaturedFieldId, string> = {
    'photo': 'featured-photo',
    'altText': 'featured-alt-text',
    'year': 'featured-year',
    'instagramPostUrl': 'featured-instagram-post-url',
    'cosplayer.userId': 'featured-cosplayer-member',
    'cosplayer.name': 'featured-cosplayer-name',
    'cosplayer.memberInstagram': 'featured-cosplayer-instagram',
    'cosplayer.instagram': 'featured-cosplayer-instagram',
    'photographer.userId': 'featured-photographer-member',
    'photographer.name': 'featured-photographer-name',
    'photographer.memberInstagram': 'featured-photographer-instagram',
    'photographer.instagram': 'featured-photographer-instagram',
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
        photo: null,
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

const isValidYear = (year: string) => /^\d{4}$/.test(year) && Number(year) >= 1900 && Number(year) <= new Date().getFullYear() + 1

/** Non-empty but not a usable Instagram handle. */
const isInvalidHandle = (handle: string) => handle.trim() !== '' && !normalizeInstagramHandle(handle)

/**
 * Form state, validation and dirty tracking of the featured-photo form. Errors only appear once a submit was
 * attempted (then live while the user corrects them); the chosen photo is checked on selection.
 * `entry` is the saved entry (it may appear after the first save); a new entry requires a photo.
 */
export function useFeaturedForm(entry: () => FeaturedCosplayRecord | null | undefined) {
    const {t} = useI18n()

    const creditSchema = (optional: boolean) => z.object({
        mode: z.enum(['member', 'free']),
        userId: z.string(),
        memberName: z.string(),
        memberInstagram: z.string(),
        name: z.string(),
        instagram: z.string(),
    }).superRefine((draft, ctx) => {
        const fail = (path: keyof CreditDraft, message: string) => ctx.addIssue({code: z.ZodIssueCode.custom, path: [path], message})
        const invalidHandle = t('featured.admin.form.credit.instagram.invalid')
        if (draft.mode === 'member') {
            if (!draft.userId && !optional) fail('userId', t('featured.admin.form.credit.member.required'))
            if (draft.userId && isInvalidHandle(draft.memberInstagram)) fail('memberInstagram', invalidHandle)
            return
        }
        const hasContent = Boolean(draft.name.trim() || draft.instagram.trim())
        if (!draft.name.trim() && (!optional || hasContent)) fail('name', t('featured.admin.form.credit.name.required'))
        if (isInvalidHandle(draft.instagram)) fail('instagram', invalidHandle)
    })

    const schema = computed(() => toTypedSchema(z.object({
        photo: z.custom<File | null>().refine(file => file !== null || Boolean(entry()), t('featured.admin.form.photo.required')),
        altText: z.string().trim().min(1, t('featured.admin.form.altText.required')),
        character: z.string(),
        event: z.string(),
        year: z.string().refine(year => !year.trim() || isValidYear(year.trim()), t('featured.admin.form.year.invalid')),
        instagramPostUrl: z.string().refine(
            url => !url.trim() || Boolean(normalizeInstagramPostUrl(url)),
            t('featured.admin.form.instagramPostUrl.invalid'),
        ),
        active: z.boolean(),
        cosplayer: creditSchema(false),
        photographer: creditSchema(true),
    })))

    const {defineField, errors, handleSubmit, isSubmitting, meta, resetForm, setFieldError, setFieldValue, submitCount, values} =
        useForm<FeaturedFormValues>({validationSchema: schema, initialValues: initialValues(entry())})

    // Stay quiet until a submit attempt, then re-validate on every change so messages (and the summary) track the fixes.
    const eager = () => ({validateOnModelUpdate: submitCount.value > 0})

    const [photo] = defineField('photo', eager)
    const [altText] = defineField('altText', eager)
    const [character] = defineField('character')
    const [event] = defineField('event')
    const [year] = defineField('year', eager)
    const [instagramPostUrl] = defineField('instagramPostUrl', eager)
    const [active] = defineField('active')

    /** One credit as a single model; each of its values is its own field so it can carry its own error. */
    function defineCredit(role: CreditRole) {
        const [mode] = defineField(`${role}.mode`, eager)
        const [userId] = defineField(`${role}.userId`, eager)
        const [memberName] = defineField(`${role}.memberName`, eager)
        const [memberInstagram] = defineField(`${role}.memberInstagram`, eager)
        const [name] = defineField(`${role}.name`, eager)
        const [instagram] = defineField(`${role}.instagram`, eager)
        return computed<CreditDraft>({
            get: () => ({
                mode: mode.value,
                userId: userId.value,
                memberName: memberName.value,
                memberInstagram: memberInstagram.value,
                name: name.value,
                instagram: instagram.value,
            }),
            set: (draft) => {
                mode.value = draft.mode
                userId.value = draft.userId
                memberName.value = draft.memberName
                memberInstagram.value = draft.memberInstagram
                name.value = draft.name
                instagram.value = draft.instagram
            },
        })
    }

    const cosplayer = defineCredit('cosplayer')
    const photographer = defineCredit('photographer')

    /** Errors of a credit under the names `FeaturedCreditField` shows them with. */
    const creditErrors = (role: CreditRole) => computed(() => ({
        member: errors.value[`${role}.userId`],
        name: errors.value[`${role}.name`],
        instagram: errors.value[`${role}.memberInstagram`] ?? errors.value[`${role}.instagram`],
    }))

    /** Every current error in page order; empty until a submit was attempted. */
    const problems = computed<FeaturedFormProblem[]>(() => {
        if (submitCount.value === 0) return []
        return (Object.keys(FEATURED_FIELD_DOM_IDS) as FeaturedFieldId[]).flatMap((field) => {
            const message = errors.value[field]
            return message ? [{field, message}] : []
        })
    })

    const dirty = computed(() => meta.value.dirty)

    /** Treat the current values (and no pending file) as saved. */
    function markSaved() {
        resetForm({values: {...values, photo: null}})
    }

    /** Checks a newly chosen file (type, size, width). A rejected file is dropped and the reason shown at the photo field. */
    async function selectFile(candidate: File | null): Promise<void> {
        setFieldError('photo', undefined)
        const problem = candidate ? await validateFeaturedFile(candidate) : null
        if (problem) {
            setFieldValue('photo', null, false)
            setFieldError('photo', t(`featured.admin.form.photo.errors.${problem}`))
            return
        }
        photo.value = candidate
    }

    /** The persisted fields; call once validation passed. */
    function toInput(): FeaturedEntryInput {
        const yearValue = values.year.trim()
        return {
            altText: values.altText.trim(),
            character: values.character.trim() || null,
            event: values.event.trim() || null,
            year: yearValue ? Number(yearValue) : null,
            instagramPostUrl: normalizeInstagramPostUrl(values.instagramPostUrl) || null,
            cosplayer: creditDraftToInput(values.cosplayer) ?? {},
            photographer: creditDraftToInput(values.photographer),
        }
    }

    function removePhotographer() {
        photographer.value = emptyCreditDraft()
    }

    return {
        photo,
        altText,
        character,
        event,
        year,
        instagramPostUrl,
        active,
        cosplayer,
        photographer,
        cosplayerErrors: creditErrors('cosplayer'),
        photographerErrors: creditErrors('photographer'),
        errors,
        problems,
        dirty,
        isSubmitting,
        handleSubmit,
        selectFile,
        toInput,
        markSaved,
        removePhotographer,
    }
}
