import {
    AdminAddUserToGroupCommand,
    AdminGetUserCommand,
    AdminListGroupsForUserCommand,
    AdminRemoveUserFromGroupCommand,
    CognitoIdentityProviderClient,
    ListUsersCommand,
    ListUsersInGroupCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import {isConditionFailed} from '#shared/dynamo';
import {publicGroupsOf} from './groups';
import {type MfaFacts, mfaFactsOf, staffGroupsToRevoke} from './mfa';

/** Cognito calls shared by the group Lambdas (`set-user-group`, `set-own-group`, `list-group-members`). */
const cognito = new CognitoIdentityProviderClient({});

function getUserPoolId(): string {
    const id = process.env.USER_POOL_ID;
    if (!id) throw new Error('USER_POOL_ID env var not set');
    return id;
}

/** The user ids (sub) of everyone in the group, all pages. */
export async function listMemberIds(groupName: string): Promise<string[]> {
    const subs: string[] = [];
    let nextToken: string | undefined;
    do {
        const page = await cognito.send(new ListUsersInGroupCommand({
            UserPoolId: getUserPoolId(),
            GroupName: groupName,
            NextToken: nextToken,
        }));
        for (const user of page.Users ?? []) {
            const sub = user.Attributes?.find(a => a.Name === 'sub')?.Value;
            if (sub) subs.push(sub);
        }
        nextToken = page.NextToken;
    } while (nextToken);
    return subs;
}

export async function getCognitoUsername(userId: string): Promise<string> {
    const result = await cognito.send(new ListUsersCommand({
        UserPoolId: getUserPoolId(),
        Filter: `sub = "${userId}"`,
        Limit: 1,
    }));
    const username = result.Users?.[0]?.Username;
    if (!username) throw new Error(`No Cognito user found with sub: ${userId}`);
    return username;
}

/** Who the user is for the MFA rules: Cognito username plus password/TOTP facts (see `mfa.ts`). */
export async function describeMfa(userId: string): Promise<{ username: string; facts: MfaFacts }> {
    const username = await getCognitoUsername(userId);
    const user = await cognito.send(new AdminGetUserCommand({UserPoolId: getUserPoolId(), Username: username}));
    return {username, facts: mfaFactsOf(user)};
}

/** Takes the staff roles (Admin, Moderator) away from a user who may not hold them. Returns the groups removed. */
export async function revokeStaffRoles(username: string, facts: MfaFacts): Promise<string[]> {
    const groups = await getGroupsOfUsername(username);
    const revoked = staffGroupsToRevoke(facts, groups);
    for (const groupName of revoked) {
        await cognito.send(new AdminRemoveUserFromGroupCommand({UserPoolId: getUserPoolId(), Username: username, GroupName: groupName}));
    }
    return revoked;
}

/** Puts the user (by sub) in the group, or takes them out of it. Returns their Cognito username. */
export async function applyMembership(userId: string, groupName: string, inGroup: boolean): Promise<string> {
    const userPoolId = getUserPoolId();
    const username = await getCognitoUsername(userId);
    if (inGroup) {
        await cognito.send(new AdminAddUserToGroupCommand({UserPoolId: userPoolId, Username: username, GroupName: groupName}));
        return username;
    }
    const groups = await cognito.send(new AdminListGroupsForUserCommand({UserPoolId: userPoolId, Username: username}));
    if (groups.Groups?.some(g => g.GroupName === groupName)) {
        await cognito.send(new AdminRemoveUserFromGroupCommand({UserPoolId: userPoolId, Username: username, GroupName: groupName}));
    }
    return username;
}

/** The user's current Cognito groups, by username (not sub — Cognito's group APIs take the username). */
async function getGroupsOfUsername(username: string): Promise<string[]> {
    const result = await cognito.send(new AdminListGroupsForUserCommand({UserPoolId: getUserPoolId(), Username: username}));
    return (result.Groups ?? []).map(g => g.GroupName).filter((name): name is string => !!name);
}

/**
 * Re-reads the user's Cognito groups and mirrors the badge/pill-worthy ones onto `Profile.publicGroups`, so the
 * frontend never has to ask Cognito who is in a group (see `set-user-group`, `set-own-group`). Best-effort: a missing
 * Profile row (a user who never finished onboarding) is not an error, there is simply nothing to mirror onto yet.
 */
export async function syncPublicGroups(
    dynamo: { update(table: string, key: Record<string, any>, options: { set: Record<string, any>; condition: {expression: string} }): Promise<unknown> },
    profileTable: string,
    userId: string,
    username: string,
): Promise<void> {
    const groups = await getGroupsOfUsername(username);
    try {
        await dynamo.update(profileTable, {userId}, {
            set: {publicGroups: publicGroupsOf(groups)},
            // Never create a Profile row from here: an update, unlike a put, would otherwise upsert one.
            condition: {expression: 'attribute_exists(userId)'},
        });
    } catch (error) {
        if (!isConditionFailed(error)) throw error;
        // No Profile row for this user (yet): nothing to mirror onto.
    }
}
