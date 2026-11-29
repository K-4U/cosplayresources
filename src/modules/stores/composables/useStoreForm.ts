import {computed, ref, type Ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {toTypedSchema} from '@vee-validate/zod'
import {useForm} from 'vee-validate'
import {z} from 'zod'
import type {Schema} from '@amplify/data/resource'
import {validateOnceFlagged} from '@/utils/formValidation'

export const STORE_FORM_URL_STEP = 1
export const STORE_FORM_DETAILS_STEP = 2

export interface StoreFormValues {
  url: string
  name: string
  description: string
  faviconUrl: string
  priceRange: string | null
  tagIds: string[]
  shippingTime: string | null
  shipFrom: string[]
  paymentMethods: string[]
  customerServiceLanguages: string[]
}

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

const withoutNulls = (list: (string | null)[] | null | undefined) => (list ?? []).filter((item): item is string => item != null)

/**
 * Store form answers plus one zod schema per step: the URL step only validates the URL, the details step
 * validates the rest. A form without steps (edit) is always on the details step.
 */
export function useStoreForm(step: Ref<number> = ref(STORE_FORM_DETAILS_STEP)) {
  const {t} = useI18n()

  const schema = computed(() => toTypedSchema(z.object(step.value === STORE_FORM_URL_STEP
      ? {
        url: z.string().trim().min(1, t('stores.urlRequired')).superRefine((value, ctx) => {
          const message = urlIssue(value, t)
          if (message) ctx.addIssue({code: z.ZodIssueCode.custom, message})
        }),
      }
      : {
        name: z.string().trim().min(1, t('stores.validationRequired')),
        tagIds: z.array(z.string()).min(1, t('stores.validationTagRequired')),
        paymentMethods: z.array(z.string()).min(1, t('stores.validationPaymentRequired')),
      })))

  const {defineField, errors, handleSubmit, isSubmitting, resetForm, validateField, values} = useForm<StoreFormValues>({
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

  /** Fills the form from a stored store, e.g. when opening the edit page. */
  function loadStore(store: Schema['Store']['type']) {
    resetForm({
      values: {
        url: store.url ?? '',
        name: store.name ?? '',
        description: store.description ?? '',
        faviconUrl: store.faviconUrl ?? '',
        priceRange: store.priceRange ?? null,
        tagIds: withoutNulls(store.tagIds),
        shippingTime: store.shippingTime ?? null,
        shipFrom: withoutNulls(store.shipFrom),
        paymentMethods: withoutNulls(store.paymentMethods),
        customerServiceLanguages: withoutNulls(store.customerServiceLanguages),
      },
    })
  }

  /** The answers as saved on a store: blank optional fields become `undefined`. */
  function collectData() {
    return {
      url: values.url,
      name: values.name.trim(),
      description: values.description,
      faviconUrl: values.faviconUrl || undefined,
      priceRange: values.priceRange || undefined,
      tagIds: values.tagIds,
      shippingTime: values.shippingTime || undefined,
      shipFrom: values.shipFrom.length > 0 ? values.shipFrom : undefined,
      paymentMethods: values.paymentMethods,
      customerServiceLanguages: values.customerServiceLanguages.length > 0 ? values.customerServiceLanguages : undefined,
    }
  }

  return {
    url, name, description, faviconUrl, priceRange, tagIds, shippingTime, shipFrom, paymentMethods, customerServiceLanguages,
    errors,
    isSubmitting,
    validateUrl,
    handleSubmit,
    loadStore,
    collectData,
  }
}
