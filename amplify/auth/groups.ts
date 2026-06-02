export const allGroups = ['Admin', 'Moderator', 'User', 'Cosplayer', 'Photographer'] as const;
export const allReadOnlyGroups = ['User', 'Cosplayer', 'Photographer'] as const;
export const allNonAdminGroups = ['Moderator', 'User', 'Cosplayer', 'Photographer'] as const;

export type CognitoGroup = typeof allGroups[number];
