export interface GroupMark { readonly icon: string; readonly color: string }
export interface GroupPill { readonly icon: string }

export interface GroupDefinition {
  /** A member may join and leave on their own (through `setOwnGroup`). Staff groups are admin-assigned only. */
  readonly selfAssignable: boolean;
  /** Neutral labelled pill next to the name and on the profile; `null` for none. The label is the i18n key `groups.<name>`. */
  readonly pill: GroupPill | null;
  /** Icon-only badge pinned onto the avatar. Staff only; `null` for none. `color` is a theme token. */
  readonly badge: GroupMark | null;
}

/** The ONE definition of every Cognito group. What a group may DO stays declared per module (`groupActions`). */
export const groupDefinitions = {
  Admin: {selfAssignable: false, pill: {icon: 'mdi:crown'}, badge: {icon: 'mdi:crown', color: 'badge-admin'}},
  Moderator: {selfAssignable: false, pill: {icon: 'mdi:shield'}, badge: {icon: 'mdi:shield', color: 'badge-moderator'}},
  User: {selfAssignable: false, pill: null, badge: null},
  Cosplayer: {selfAssignable: true, pill: {icon: 'mdi:drama-masks'}, badge: null},
  Photographer: {selfAssignable: true, pill: {icon: 'mdi:camera'}, badge: null},
} as const satisfies Record<string, GroupDefinition>;

export type CognitoGroup = keyof typeof groupDefinitions;

export const allGroups = Object.keys(groupDefinitions) as CognitoGroup[];

export function isKnownGroup(name: string): name is CognitoGroup {
  return allGroups.includes(name as CognitoGroup);
}

export function isSelfAssignable(name: string): boolean {
  return isKnownGroup(name) && groupDefinitions[name].selfAssignable;
}

