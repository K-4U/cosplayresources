import {describe, expect, it} from 'vitest'
import {createI18n} from 'vue-i18n'
import {z} from 'zod'
import en from '@/locales/en.json'
import {createTipFieldSchemas} from '@/modules/tips/utils/tipFormSchema'
import {passwordFields, withMatchingPasswords} from '@/modules/users/constants/authValidation'

const {t} = createI18n({legacy: false, locale: 'en', messages: {en}}).global

describe('form schemas', () => {
  it('uses the localized required messages for missing and invalid tip choices', () => {
    const fields = createTipFieldSchemas(t)
    for (const [schema, key] of [
      [fields.skillLevel, 'tips.wizard.error.step3'],
      [fields.timeRequired, 'tips.wizard.error.step4'],
      [fields.budgetImpact, 'tips.wizard.error.step5'],
    ] as const) {
      for (const value of [null, undefined, {}]) {
        const result = schema.safeParse(value)
        expect(result.success).toBe(false)
        if (!result.success) expect(result.error.issues[0]?.message).toBe(t(key))
      }
    }
  })

  it('reports mismatched passwords at the confirmation field', () => {
    const schema = withMatchingPasswords(z.object(passwordFields(t)), t)
    const result = schema.safeParse({password: 'Strong123!', confirmPassword: 'Different123!'})
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues).toContainEqual(expect.objectContaining({
        path: ['confirmPassword'],
        message: t('auth.signup.password.mismatch'),
      }))
    }
    expect(schema.safeParse({password: 'Strong123!', confirmPassword: 'Strong123!'}).success).toBe(true)
  })

  it('checks password confirmation even if another field has an invalid type', () => {
    const schema = withMatchingPasswords(z.object({email: z.string(), ...passwordFields(t)}), t)
    const result = schema.safeParse({email: null, password: 'Strong123!', confirmPassword: 'Different123!'})
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({path: ['email']}),
        expect.objectContaining({path: ['confirmPassword'], message: t('auth.signup.password.mismatch')}),
      ]))
    }
  })

  it('does not report a mismatch when either password is not a string', () => {
    const schema = withMatchingPasswords(z.object(passwordFields(t)), t)
    for (const input of [
      {password: null, confirmPassword: 'Strong123!'},
      {password: 'Strong123!', confirmPassword: undefined},
    ]) {
      const result = schema.safeParse(input)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues.map(issue => issue.message)).not.toContain(t('auth.signup.password.mismatch'))
      }
    }
  })
})
