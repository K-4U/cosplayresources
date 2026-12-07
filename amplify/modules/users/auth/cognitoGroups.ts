import {
    AdminAddUserToGroupCommand,
    AdminListGroupsForUserCommand,
    AdminRemoveUserFromGroupCommand,
    CognitoIdentityProviderClient,
    ListUsersCommand,
    ListUsersInGroupCommand,
} from '@aws-sdk/client-cognito-identity-provider';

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

async function getCognitoUsername(userId: string): Promise<string> {
    const result = await cognito.send(new ListUsersCommand({
        UserPoolId: getUserPoolId(),
        Filter: `sub = "${userId}"`,
        Limit: 1,
    }));
    const username = result.Users?.[0]?.Username;
    if (!username) throw new Error(`No Cognito user found with sub: ${userId}`);
    return username;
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
