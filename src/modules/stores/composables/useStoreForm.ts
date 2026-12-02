import {computed, ref, type Ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {toTypedSchema} from '@vee-validate/zod'
import {useForm} from 'vee-validate'
import {z, type ZodTypeAny} from 'zod'
import {validateOnceFlagged} from '@/utils/formValidation'
import type {StorePayload} from '../drafts/storeDraftType'

export const STORE_FORM_URL_STEP = 1
export const STORE_FORM_DETAILS_STEP = 2

/** The form edits exactly what a store draft holds. */
export type StoreFormValues = StorePayload

type Translate = ReturnType<typeof useI18n>['t']

/** Prepends `https://` when the user left the protocol out. */
export function normalizeStoreUrl(value: string) {
  const trimmed = value.trim()
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

/** A usable store URL needs a hostname with at least one dot and a top-level domain of 2+ characters. */
function urlIssue(value: string, t: Translate) {
  try {
    const labels = new URL(normalizeStoreUrl(value)).hostname.split('.')
    const tld = labels[labels.length - 1]
    return labels.length < 2 || tld.length < 2 || labels[0] === '' ? t('stores.urlInvalidDomain') : null
  } catch {
    return t('stores.urlInvalid')
  }
}

/** The address step has one rule of its own: a usable address. It is checked before there is a draft at all. */
const urlSchema = (t: Translate) => z.object({
  url: z.string().trim().min(1, t('stores.urlRequired')).superRefine((value, ctx) => {
    const message = urlIssue(value, t)
    if (message) ctx.addIssue({code: z.ZodIssueCode.custom, message})
  }),
})

/**
 * Store form answers, bound to vee-validate. The address step validates the address; every other step validates what
 * publishing needs, and those rules come from the draft (`StoreDraft.publishSchema`), the one place they are written.
 * A form without steps (edit) is always on the details step.
 */
export function useStoreForm(publishSchema: () => ZodTypeAny | null, step: Ref<number> = ref(STORE_FORM_DETAILS_STEP)) {
  const {t} = useI18n()

  const schema = computed(() => toTypedSchema(step.value === STORE_FORM_URL_STEP ? urlSchema(t) : (publishSchema() ?? z.object({}))))

  const {defineField, errors, resetForm, validate, validateField, values} = useForm<StoreFormValues>({
    validationSchema: schema,
    initialValues: {
      url: '',
      name: '',
      description: '',
      faviconUrl: '',
      priceRange: null,
      tagIds: [],
      shippingTime: null,
      shipFrom: [],
      paymentMethods: [],
      customerServiceLanguages: [],
    },
  })

  const [url] = defineField('url', validateOnceFlagged)
  const [name] = defineField('name', validateOnceFlagged)
  const [tagIds] = defineField('tagIds', validateOnceFlagged)
  const [paymentMethods] = defineField('paymentMethods', validateOnceFlagged)
  const [description] = defineField('description')
  const [faviconUrl] = defineField('faviconUrl')
  const [priceRange] = defineField('priceRange')
  const [shippingTime] = defineField('shippingTime')
  const [shipFrom] = defineField('shipFrom')
  const [customerServiceLanguages] = defineField('customerServiceLanguages')

  /** Validates only the URL, the one field of the first step: a form-wide check would flag the other fields too, and show their errors the moment the details step opens. */
  const validateUrl = () => validateField('url')

  /** Fills the form from a draft's values (on open and after a discard). */
  function loadValues(next: StoreFormValues) {
    // A plain deep copy: the draft's payload is a reactive proxy, which the form must not share.
    resetForm({values: JSON.parse(JSON.stringify(next)) as StoreFormValues})
  }

  /** A plain copy of the answers, in the shape a store draft holds. */
  function collectValues(): StoreFormValues {
    return {
      url: values.url,
      name: values.name,
      description: values.description,
      faviconUrl: values.faviconUrl,
      priceRange: values.priceRange,
      tagIds: [...values.tagIds],
      shippingTime: values.shippingTime,
      shipFrom: [...values.shipFrom],
      paymentMethods: [...values.paymentMethods],
      customerServiceLanguages: [...values.customerServiceLanguages],
    }
  }

  return {
    url, name, description, faviconUrl, priceRange, tagIds, shippingTime, shipFrom, paymentMethods, customerServiceLanguages,
    errors,
    validate,
    validateUrl,
    loadValues,
    collectValues,
  }
}
