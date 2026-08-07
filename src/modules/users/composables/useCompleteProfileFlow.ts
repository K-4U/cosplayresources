import {computed, ref} from 'vue'
import {captureHandledError} from '@/plugins/sentry'
import {toTypedSchema} from '@vee-validate/zod'
import {useField, useForm} from 'vee-validate'
import {z} from 'zod'
import {fetchAuthSession, fetchUserAttributes, getCurrentUser} from 'aws-amplify/auth'
import {uploadData} from 'aws-amplify/storage'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'
import {createUsernameSchema, getDefaultAvatarUrl, suggestUsernameFromAttributes} from '@/modules/users/constants/signup'
import {reauthenticateAsLinkedAccount} from '@/modules/users/composables/useAccountLinking'
import {useUsernameAvailability} from '@/modules/users/composables/useUsernameAvailability'
import {useAuth} from '@/modules/users/composables/useAuth'

function getRemoteAvatarExtension(contentType: string, pictureUrl: string) {
  if (contentType.includes('png')) return 'png'
  if (contentType.includes('gif')) return 'gif'
  if (contentType.includes('webp')) return 'webp'
  if (contentType.includes('svg')) return 'svg'

  try {
    const extension = new URL(pictureUrl).pathname.split('.').pop()?.toLowerCase()
    if (extension && ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(extension)) {
      return extension
    }
  } catch (err) {
    captureHandledError(err, {context: 'useCompleteProfileFlow.detectImageExtension'})
  }

  return 'jpg'
}

export function useCompleteProfileFlow() {
  const {t} = useI18n()
  const router = useRouter()
  const toast = useToastStore()
  const authClient = useData({authMode: 'userPool'})
  const {checkStatus} = useAuth()

  const step = ref(1)
  const customAvatarFile = ref<File | null>(null)
  const providerPictureUrl = ref('')
  const initialLoading = ref(true)
  const submitError = ref('')

  const schema = z.object({
    username: createUsernameSchema(t('auth.signupWizard.usernameInvalid')),
    nickname: z.string().trim().min(1, t('auth.completeProfile.validation.nicknameRequired')),
    pronouns: z.string().trim().min(1, t('auth.completeProfile.validation.pronounsRequired')),
  })

  const {handleSubmit, setValues, setFieldError, isSubmitting} = useForm({
    validationSchema: toTypedSchema(schema),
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
      const {data: existingProfile} = await authClient.models.Profile.get({userId: currentUser.userId}, {authMode: 'userPool'})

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
      const {valid} = await validateUsername()
      const available = await checkUsernameAvailabilityNow()

      if (!valid) {
        return
      }

      if (!available) {
        if (usernameStatus.value === 'taken') {
          setFieldError('username', t('auth.signupWizard.usernameTaken'))
        } else if (usernameStatus.value === 'invalid') {
          setFieldError('username', t('auth.signupWizard.usernameInvalid'))
        } else if (!usernameError.value) {
          submitError.value = t('auth.completeProfile.usernameCheckError')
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
          {username: claimedUsername},
          {authMode: 'userPool'},
        )

        if (!claimResult?.success) {
          if (claimResult?.reason === 'username_taken') {
            step.value = 1
            submitError.value = t('auth.signupWizard.usernameTaken')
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
        await uploadData({
          path: profilePicPath,
          data: customAvatarFile.value,
          options: {contentType: customAvatarFile.value.type || 'application/octet-stream'},
        }).result
      } else if (providerPictureUrl.value) {
        try {
          const response = await fetch(providerPictureUrl.value)
          if (!response.ok) throw new Error(`Avatar fetch failed with ${response.status}`)
          const avatarBlob = await response.blob()
          const contentType = avatarBlob.type || response.headers.get('content-type') || 'image/jpeg'
          const extension = getRemoteAvatarExtension(contentType, providerPictureUrl.value)
          profilePicPath = `profile-pics/${identityId}/${Date.now()}-social-avatar.${extension}`
          await uploadData({
            path: profilePicPath,
            data: avatarBlob,
            options: {contentType},
          }).result
        } catch (error) {
          captureHandledError(error, {context: 'useCompleteProfileFlow.importFederatedAvatar'})
          console.warn('Failed to import federated avatar, falling back to default avatar.', error)
        }
      }

      if (!profilePicPath) {
        const svgUrl = getDefaultAvatarUrl(values.pronouns)
        const svgContent = await (await fetch(svgUrl)).text()
        profilePicPath = `profile-pics/${identityId}/default-avatar.svg`
        await uploadData({
          path: profilePicPath,
          data: svgContent,
          options: {contentType: 'image/svg+xml'},
        }).result
      }

      await authClient.models.Profile.create({
        userId,
        username: claimedUsername,
        nickname: values.nickname.trim(),
        pronouns: values.pronouns,
        profilePic: profilePicPath,
      }, {authMode: 'userPool'})

      await checkStatus()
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
    username,
    nickname,
    pronouns,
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
