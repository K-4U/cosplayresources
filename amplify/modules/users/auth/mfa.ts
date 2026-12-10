/**
 * The MFA rules for staff, pure (no AWS, no Vue): used by the Lambdas that promote, demote and reset, and by tests.
 * Spec: `brainstorms/2026-12-09-mfa.md`.
 *
 * Admin and Moderator must have TOTP unless the account has no password at all (a Google/Discord-only account: the
 * provider already holds the second factor). Cognito cannot require MFA per group, so the pool is OPTIONAL and these
 * rules are the enforcement: refuse the promotion, and take the role away when TOTP is gone.
 */
export const STAFF_GROUPS = ['Admin', 'Moderator'] as const;

/**
 * Rollout switch for the sign-in backstop (`post-authentication`): while false, a staff member without TOTP keeps the role
 * at sign-in. Flip it to true (and deploy) only after every current Admin and Moderator with a password has turned
 * TOTP on, or they lose the role at their next sign-in and only an Admin can give it back. The promotion check
 * (`set-user-group`) and the `mfa` Lambda always apply: this switch gates nothing but the automatic demotion.
 */
export const STAFF_MFA_ENFORCED = false;

export function isStaffGroup(name: string): boolean {
    return (STAFF_GROUPS as readonly string[]).includes(name);
}

/** The parts of Cognito's `AdminGetUser` answer the rules read. */
export interface CognitoUserFacts {
    UserAttributes?: ReadonlyArray<{ Name?: string; Value?: string }>;
    /** `SOFTWARE_TOKEN_MFA` when TOTP is enabled, `SMS_MFA` / `EMAIL_OTP` for the factors this app does not offer. */
    UserMFASettingList?: readonly string[];
}

export interface MfaFacts {
    /** A password login exists (`custom:passwordSetAt`, the same signal `link-federated-account` uses). */
    hasPassword: boolean;
    totpEnabled: boolean;
}

export function mfaFactsOf(user: CognitoUserFacts): MfaFacts {
    return {
        hasPassword: Boolean(user.UserAttributes?.some(a => a.Name === 'custom:passwordSetAt' && a.Value)),
        totpEnabled: Boolean(user.UserMFASettingList?.includes('SOFTWARE_TOKEN_MFA')),
    };
}

/** May this account hold a staff role? No password means no password login to protect. */
export function mayHoldStaffRole(facts: MfaFacts): boolean {
    return !facts.hasPassword || facts.totpEnabled;
}

/** The staff groups to take away from this user: all of the ones they are in when they may not hold the role. */
export function staffGroupsToRevoke(facts: MfaFacts, currentGroups: readonly string[]): string[] {
    if (mayHoldStaffRole(facts)) return [];
    return STAFF_GROUPS.filter(group => currentGroups.includes(group));
}

/** The text a refused promotion carries (the admin page matches on it). */
export const MFA_REQUIRED = 'MFA_REQUIRED';
