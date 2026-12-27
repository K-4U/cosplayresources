import {computed, ref} from 'vue'
import {captureHandledError} from '@/plugins/sentry'
import {useField, useForm} from 'vee-validate'
import {z} from 'zod'
import {fetchAuthSession, fetchUserAttributes, getCurrentUser, updateUserAttributes} from 'aws-amplify/auth'
import {useStorage} from '@/composables/useStorage'
import {uploaderMetadata} from '@/utils/uploaderMetadata'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'
import {identityFields, usernameFields} from '@/modules/users/constants/authValidation'
import {getDefaultAvatarUrl, suggestUsernameFromAttributes} from '@/modules/users/constants/signup'
import {reauthenticateAsLinkedAccount} from '@/modules/users/composables/useAccountLinking'
import {useUsernameAvailability} from '@/modules/users/composables/useUsernameAvailability'
import {BETA} from '@amplify/modules/generic/shared/config'
import {useInvite} from '@/modules/users/composables/useInvite'
import {useAuth} from '@/modules/users/composables/useAuth'
import {normalizeLanguage} from '@/plugins/i18n'
import {useOwnGroups} from '@/modules/users/composables/useOwnGroups'
import type {CognitoGroup} from '@amplify/modules/users/auth/groups'

export function useCompleteProfileFlow() {
  const {t, locale} = useI18n()
  const router = useRouter()
  const toast = useToastStore()
  const authClient = useData()
  const {checkStatus} = useAuth()
  const {save: saveOwnGroups} = useOwnGroups()
  const {acceptedInvite, rejectInvite, clearInvite} = useInvite()

  const step = ref(1)
  const ageConfirmed = ref(false)
  const agreementError = ref('')
  const customAvatarFile = ref<File | null>(null)
  const providerPictureUrl = ref('')
  const initialLoading = ref(true)
  const submitError = ref('')

  const schema = z.object({
    ...usernameFields(t),
    ...identityFields(t),
  })

  const {handleSubmit, setValues, setFieldError, isSubmitting} = useForm({
    validationSchema: schema,
    initialValues: {
      username: '',
      nickname: '',
      pronouns: '',
    },
  })

  const {value: usernameValue, errorMessage: usernameError, validate: validateUsername} = useField<string>('username')
  const {value: nicknameValue, errorMessage: nicknameError, validate: validateNickname} = useField<string>('nickname')
  const {value: pronounsValue, errorMessage: pronounsError, validate: validatePronouns} = useField<string>('pronouns')

  const username = computed({
    get: () => usernameValue.value ?? '',
    set: (value: string) => {
      usernameValue.value = value
    },
  })

  const nickname = computed({
    get: () => nicknameValue.value ?? '',
    set: (value: string) => {
      nicknameValue.value = value
    },
  })

  const groups = ref<CognitoGroup[]>([])

  const pronouns = computed({
    get: () => pronounsValue.value ?? '',
    set: (value: string) => {
      pronounsValue.value = value
    },
  })

  const {usernameStatus, usernameSuggestions, checkUsernameAvailabilityNow} = useUsernameAvailability(username)

  const currentStepLabel = computed(() => {
    if (step.value === 1) return t('auth.completeProfile.steps.username')
    if (step.value === 2) return t('auth.completeProfile.steps.identity')
    return t('auth.completeProfile.steps.avatar')
  })

  const defaultAvatarPreview = computed(() => getDefaultAvatarUrl(pronouns.value || ''))

  async function load() {
    initialLoading.value = true
    submitError.value = ''

    try {
      const [currentUser, attributes] = await Promise.all([getCurrentUser(), fetchUserAttributes()])
      const {data: existingProfile} = await authClient.models.Profile.get({userId: currentUser.userId})

      if (existingProfile || attributes['custom:passwordSetAt']) {
        await router.replace('/')
        return
      }

      const emailLocalPart = attributes.email?.split('@')[0] ?? ''
      setValues({
        username: suggestUsernameFromAttributes(
          attributes.preferred_username,
          attributes.given_name,
          attributes.name,
          attributes.nickname,
          emailLocalPart,
          currentUser.username,
        ),
        nickname: (attributes.nickname || attributes.given_name || attributes.name || '').trim(),
        pronouns: String(attributes['custom:pronouns'] ?? ''),
      })

      providerPictureUrl.value = typeof attributes.picture === 'string' ? attributes.picture : ''
    } catch (error: any) {
      captureHandledError(error, {context: 'useCompleteProfileFlow.loadCurrentUser'})
      submitError.value = error.message || t('auth.completeProfile.loadError')
      toast.error(submitError.value)
      await router.replace('/login')
    } finally {
      initialLoading.value = false
    }
  }

  async function nextStep() {
    submitError.value = ''

    if (step.value === 1) {
      agreementError.value = ageConfirmed.value ? '' : t('auth.agreement.required')
      if (!ageConfirmed.value) return

      const {valid} = await validateUsername()
      const available = await checkUsernameAvailabilityNow()

      if (!valid) {
        return
      }

      if (!available) {
        if (usernameStatus.value === 'taken') {
          setFieldError('username', t('auth.signupWizard.username.taken'))
        } else if (usernameStatus.value === 'invalid') {
          setFieldError('username', t('auth.signupWizard.username.invalid'))
        } else if (!usernameError.value) {
          submitError.value = t('auth.completeProfile.username.checkError')
        }
        return
      }

      step.value = 2
      return
    }

    const [nicknameResult, pronounsResult] = await Promise.all([
      validateNickname(),
      validatePronouns(),
    ])

    if (!nicknameResult.valid || !pronounsResult.valid) {
      return
    }

    step.value = 3
  }

  function previousStep() {
    if (step.value > 1) {
      step.value -= 1
    }
  }

  const complete = handleSubmit(async (values) => {
    submitError.value = ''

    try {
      const claimedUsername = values.username.trim()
      let currentUser = await getCurrentUser()

      // After claimNativeUsername succeeds once, retries/reloads are already authenticated as the
      // newly created native account (same username, still no Profile yet). Skip re-claiming in
      // that case so a later avatar/Profile.create failure remains retryable.
      if (currentUser.username !== claimedUsername) {
        const {data: claimResult} = await authClient.mutations.claimNativeUsername(
          {username: claimedUsername, ...(BETA ? {inviteCode: acceptedInvite.value} : {})}
        )

        if (claimResult?.reason === 'invite_invalid') {
          // The page shows the invite question again; what was filled in here stays.
          await rejectInvite()
          return
        }

        if (!claimResult?.success) {
          if (claimResult?.reason === 'username_taken') {
            step.value = 1
            submitError.value = t('auth.signupWizard.username.taken')
            setFieldError('username', submitError.value)
          } else {
            submitError.value = t('auth.completeProfile.submitError')
          }

          toast.error(submitError.value)
          return
        }

        if (!claimResult.nativeUsername || !claimResult.linkToken) {
          submitError.value = t('auth.completeProfile.submitError')
          toast.error(submitError.value)
          await router.replace('/login')
          return
        }

        const reauthenticated = await reauthenticateAsLinkedAccount(claimResult.nativeUsername, claimResult.linkToken)
        if (!reauthenticated) {
          submitError.value = t('auth.completeProfile.submitError')
          toast.error(submitError.value)
          await router.replace('/login')
          return
        }

        currentUser = await getCurrentUser()
      }

      const {userId} = currentUser
      const {identityId} = await fetchAuthSession()
      if (!identityId) throw new Error('Missing identityId for upload path')

      let profilePicPath = ''

      if (customAvatarFile.value) {
        const sanitized = customAvatarFile.value.name.replace(/\s+/g, '-')
        profilePicPath = `profile-pics/${identityId}/${Date.now()}-${sanitized}`
        await useStorage().upload({
          path: profilePicPath,
          data: customAvatarFile.value,
          options: {contentType: customAvatarFile.value.type || 'application/octet-stream', metadata: await uploaderMetadata()},
        })
      } else if (providerPictureUrl.value) {
        // Imported server-side (link-federated-account Lambda) from the account's Cognito
        // `picture` attribute; failures are logged there. Falls back to the default avatar.
        try {
          const {data: importResult} = await authClient.mutations.importProviderAvatar()
          if (importResult?.success && importResult.profilePicPath) {
            profilePicPath = importResult.profilePicPath
          } else {
            console.warn('Provider avatar import failed, falling back to default avatar.', importResult?.reason)
          }
        } catch (error) {
          captureHandledError(error, {context: 'useCompleteProfileFlow.importProviderAvatar'})
        }
      }

      if (!profilePicPath) {
        const svgUrl = getDefaultAvatarUrl(values.pronouns)
        const svgContent = await (await fetch(svgUrl)).text()
        profilePicPath = `profile-pics/${identityId}/default-avatar.svg`
        await useStorage().upload({
          path: profilePicPath,
          data: svgContent,
          options: {contentType: 'image/svg+xml', metadata: await uploaderMetadata()},
        })
      }

      await updateUserAttributes({userAttributes: {locale: normalizeLanguage(locale.value)}})
      await authClient.models.Profile.create({
        userId,
        username: claimedUsername,
        nickname: values.nickname.trim(),
        pronouns: values.pronouns,
        profilePic: profilePicPath,
      })

      if (groups.value.length && !await saveOwnGroups([], groups.value)) toast.error(t('groups.optIn.saveFailed'))

      await checkStatus()
      // Only now: until the session is known to be the new account's, the page would ask for an invite again.
      clearInvite()
      toast.success(t('auth.completeProfile.successMessage'))
      await router.replace('/')
    } catch (error: any) {
      captureHandledError(error, {context: 'useCompleteProfileFlow.finishSetup'})
      submitError.value = error.message || t('auth.completeProfile.submitError')
      toast.error(submitError.value)
    }
  })

  return {
    step,
    ageConfirmed,
    agreementError,
    username,
    nickname,
    pronouns,
    groups,
    customAvatarFile,
    providerPictureUrl,
    defaultAvatarPreview,
    usernameStatus,
    usernameSuggestions,
    usernameError,
    nicknameError,
    pronounsError,
    initialLoading,
    isSubmitting,
    submitError,
    currentStepLabel,
    load,
    nextStep,
    previousStep,
    complete,
  }
}
