/** Cognito groups created by the infra stack (infra constructs/Auth.GROUPS). */
export const allGroups = ['Admin', 'Moderator', 'User', 'Cosplayer', 'Photographer'] as const

export type CognitoGroup = typeof allGroups[number]
