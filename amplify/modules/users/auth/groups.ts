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

/** A group worth showing: it has a pill or a badge. These are the ones mirrored onto `Profile.publicGroups`. */
export function isPublicGroup(name: string): name is CognitoGroup {
  return isKnownGroup(name) && (groupDefinitions[name].pill !== null || groupDefinitions[name].badge !== null);
}

/** Every known group that is worth showing, in declaration order (badge/pill precedence follows this order). */
export const publicGroups = allGroups.filter(isPublicGroup);

/** Narrows a Cognito group list down to the ones worth mirroring onto `Profile.publicGroups`. */
export function publicGroupsOf(groups: readonly string[]): CognitoGroup[] {
  return publicGroups.filter((name) => groups.includes(name));
}

/** A `Profile.publicGroups` value as it comes back from the API: Amplify types a string array's elements as nullable. */
type PublicGroups = readonly (string | null | undefined)[] | null | undefined;

/** The badge/pill role shown next to a member's name: `Profile.publicGroups` -> 'admin' | 'moderator' | null. */
export function roleOf(groups: PublicGroups): 'admin' | 'moderator' | null {
  if (!groups) return null;
  if (groups.includes('Admin')) return 'admin';
  if (groups.includes('Moderator')) return 'moderator';
  return null;
}

/** The neutral pills to show for a member (badge groups are left out: the avatar badge already says it). */
export function pillGroupsOf(groups: PublicGroups): CognitoGroup[] {
  if (!groups) return [];
  return publicGroups.filter((name) => groupDefinitions[name].pill && !groupDefinitions[name].badge && groups.includes(name));
}

/** The icon-only badge to pin onto a member's avatar: first group (declaration order) with a badge they are in. */
export function avatarBadgeOf(groups: PublicGroups): (GroupMark & {group: CognitoGroup}) | null {
  if (!groups) return null;
  const group = publicGroups.find((name) => groupDefinitions[name].badge && groups.includes(name));
  return group ? {...groupDefinitions[group].badge!, group} : null;
}

