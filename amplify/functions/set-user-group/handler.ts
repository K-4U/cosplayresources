import {
    AdminAddUserToGroupCommand,
    AdminListGroupsForUserCommand,
    AdminRemoveUserFromGroupCommand,
    CognitoIdentityProviderClient,
    ListUsersCommand,
    ListUsersInGroupCommand,
} from '@aws-sdk/client-cognito-identity-provider';

const cognito = new CognitoIdentityProviderClient({});
const USER_POOL_ID = process.env.USER_POOL_ID!;

interface AppSyncIdentity {
    claims?: {
        'cognito:groups'?: string[];
    };
}

interface AppSyncEvent {
    arguments: { groupName: string; userId?: string; inGroup?: boolean };
    identity?: AppSyncIdentity;
    info?: { fieldName: string };
}

async function getCognitoUsername(userId: string): Promise<string> {
    // Look up Cognito username by sub (userId). The sub is stored as an attribute
    // on the Cognito user object, so we can filter on it.
    const result = await cognito.send(new ListUsersCommand({
        UserPoolId: USER_POOL_ID,
        Filter: `sub = "${userId}"`,
        Limit: 1,
    }));
    const username = result.Users?.[0]?.Username;
    if (!username) throw new Error(`No Cognito user found with sub: ${userId}`);
    return username;
}

export const handler = async (event: AppSyncEvent) => {
    // IAM-level enforcement: AppSync allow.group('Admin') is the first gate;
    // this Lambda-level check is the second.
    const callerGroups = event.identity?.claims?.['cognito:groups'] ?? [];
    if (!callerGroups.includes('Admin')) {
        throw new Error('Unauthorized: Admin group membership required');
    }

    const {groupName} = event.arguments;

    // listGroupMembers query — return all Cognito subs in the group
    if (event.info?.fieldName === 'listGroupMembers') {
        const result = await cognito.send(new ListUsersInGroupCommand({
            UserPoolId: USER_POOL_ID,
            GroupName: groupName,
        }));
        return (result.Users ?? [])
            .map(u => u.Attributes?.find(a => a.Name === 'sub')?.Value)
            .filter((sub): sub is string => !!sub);
    }

    // setUserGroup mutation — add or remove user from group
    const {userId, inGroup} = event.arguments;
    if (!userId || inGroup === undefined) {
        throw new Error('userId and inGroup are required for setUserGroup');
    }

    const username = await getCognitoUsername(userId);

    if (inGroup) {
        await cognito.send(new AdminAddUserToGroupCommand({
            UserPoolId: USER_POOL_ID,
            Username: username,
            GroupName: groupName,
        }));
    } else {
        const groups = await cognito.send(new AdminListGroupsForUserCommand({
            UserPoolId: USER_POOL_ID,
            Username: username,
        }));
        const isInGroup = groups.Groups?.some(g => g.GroupName === groupName);
        if (isInGroup) {
            await cognito.send(new AdminRemoveUserFromGroupCommand({
                UserPoolId: USER_POOL_ID,
                Username: username,
                GroupName: groupName,
            }));
        }
    }

    return true;
};
