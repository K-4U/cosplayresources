import {z} from 'zod'
import {createUsernameSchema} from '@/modules/users/constants/signup'

export const PASSWORD_MIN_LENGTH = 8
export const VERIFICATION_CODE_LENGTH = 6

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const VERIFICATION_CODE_PATTERN = new RegExp(`^\\d{${VERIFICATION_CODE_LENGTH}}$`)

type Translate = (key: string) => string

/** Validates only the given fields of a form whose schema covers more than the part currently on screen. */
export async function validateFields<Field extends string>(
  validateField: (field: Field) => Promise<{valid: boolean}>,
  fields: readonly Field[],
) {
  const results = await Promise.all(fields.map(field => validateField(field)))
  return results.every(result => result.valid)
}

export const createEmailSchema = (t: Translate) => z.string().trim().regex(EMAIL_PATTERN, t('auth.signup.invalidEmail'))

export const createVerificationCodeSchema = (t: Translate) =>
  z.string().regex(VERIFICATION_CODE_PATTERN, t('auth.validation.codeInvalid'))

/** An existing password (login, current password, account linking): any non-empty value, no policy checks. */
export const createExistingPasswordSchema = (t: Translate) => z.string().min(1, t('auth.validation.passwordRequired'))

export const usernameFields = (t: Translate) => ({
  username: createUsernameSchema(t('auth.signupWizard.username.invalid')),
})

export const identityFields = (t: Translate) => ({
  nickname: z.string().trim().min(1, t('auth.completeProfile.validation.nicknameRequired')),
  pronouns: z.string().trim().min(1, t('auth.completeProfile.validation.pronounsRequired')),
})

/** A new password and its confirmation; wrap the schema containing them in `withMatchingPasswords`. */
export const passwordFields = (t: Translate) => ({
  // The same rules the account pool enforces (and Step4Password lists), so a weak password never reaches Cognito.
  password: z.string()
    .min(PASSWORD_MIN_LENGTH, t('auth.signup.req.length'))
    .regex(/[A-Z]/, t('auth.errors.passwordPolicy'))
    .regex(/[a-z]/, t('auth.errors.passwordPolicy'))
    .regex(/[0-9]/, t('auth.errors.passwordPolicy'))
    .regex(/[^A-Za-z0-9]/, t('auth.errors.passwordPolicy')),
  confirmPassword: z.string(),
})

type PasswordFieldsShape = ReturnType<typeof passwordFields>
const passwordPair = z.object({password: z.string(), confirmPassword: z.string()})

export function withMatchingPasswords<Shape extends z.ZodRawShape & PasswordFieldsShape>(
  schema: z.ZodObject<Shape>,
  t: Translate,
) {
  return schema.refine(
    values => 'password' in values && 'confirmPassword' in values && values.password === values.confirmPassword,
    {
      message: t('auth.signup.password.mismatch'),
      path: ['confirmPassword'],
      when: ({value}) => passwordPair.safeParse(value).success,
    },
  )
}
