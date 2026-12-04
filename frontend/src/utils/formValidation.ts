/**
 * Field config for vee-validate's `defineField`: stay quiet while typing, but once a submit attempt flagged the
 * field, re-validate on every change so the message clears as soon as it is fixed.
 */
export const validateOnceFlagged = (state: { errors: string[] }) => ({validateOnModelUpdate: state.errors.length > 0})
