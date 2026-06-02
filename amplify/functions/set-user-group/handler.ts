import {
    AdminAddUserToGroupCommand,
    AdminListGroupsForUserCommand,
    AdminRemoveUserFromGroupCommand,
    CognitoIdentityProviderClient,
    ListUsersCommand,
    ListUsersInGroupCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import {GetParameterCommand, SSMClient} from '@aws-sdk/client-ssm';

const cognito = new CognitoIdentityProviderClient({});
const ssm = new SSMClient({});
let cachedUserPoolId: string | undefined;

interface AppSyncIdentity {
    claims?: {
        'cognito:groups'?: string[];
    };
}

interface AppSyncEvent {
    arguments: { groupName: string; userId?: string; inGroup?: boolean };
    identity?: AppSyncIdentity;
}

async function getUserPoolId(): Promise<string> {
    if (cachedUserPoolId) {
        return cachedUserPoolId;
    }

    const result = await ssm.send(new GetParameterCommand({
        Name: '/cosplay/auth/userPoolId',
    }));
    const userPoolId = result.Parameter?.Value;

    if (!userPoolId) {
        throw new Error('User pool id not found in SSM');
    }

    cachedUserPoolId = userPoolId;
    return userPoolId;
}

async function getCognitoUsername(userId: string): Promise<string> {
    const result = await cognito.send(new ListUsersCommand({
        UserPoolId: await getUserPoolId(),
        Filter: `sub = "${userId}"`,
        Limit: 1,
    }));
    const username = result.Users?.[0]?.Username;
    if (!username) throw new Error(`No Cognito user found with sub: ${userId}`);
    return username;
}

export const handler = async (event: AppSyncEvent) => {
    const callerGroups = event.identity?.claims?.['cognito:groups'] ?? [];
    const {groupName, userId, inGroup} = event.arguments;
    const userPoolId = await getUserPoolId();

    if (userId === undefined) {
        const result = await cognito.send(new ListUsersInGroupCommand({
            UserPoolId: userPoolId,
            GroupName: groupName,
        }));
        return (result.Users ?? [])
            .map(u => u.Attributes?.find(a => a.Name === 'sub')?.Value)
            .filter((sub): sub is string => !!sub);
    }

    if (!callerGroups.includes('Admin')) {
        throw new Error('Unauthorized: Admin group membership required');
    }

    if (inGroup === undefined) {
        throw new Error('inGroup is required for setUserGroup');
    }

    const username = await getCognitoUsername(userId);

    if (inGroup) {
        await cognito.send(new AdminAddUserToGroupCommand({
            UserPoolId: userPoolId,
            Username: username,
            GroupName: groupName,
        }));
    } else {
        const groups = await cognito.send(new AdminListGroupsForUserCommand({
            UserPoolId: userPoolId,
            Username: username,
        }));
        const isInGroup = groups.Groups?.some(g => g.GroupName === groupName);
        if (isInGroup) {
            await cognito.send(new AdminRemoveUserFromGroupCommand({
                UserPoolId: userPoolId,
                Username: username,
                GroupName: groupName,
            }));
        }
    }

    return true;
};
