import {
    AdminAddUserToGroupCommand,
    AdminListGroupsForUserCommand,
    AdminRemoveUserFromGroupCommand,
    CognitoIdentityProviderClient,
    ListUsersCommand,
    ListUsersInGroupCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import {ForbiddenError, withForbiddenLogging} from '../../../../generic/shared/forbidden';
import {withSentry} from '../../../../generic/shared/sentry';

const cognito = new CognitoIdentityProviderClient({});

function getUserPoolId(): string {
    const id = process.env.USER_POOL_ID;
    if (!id) throw new Error('USER_POOL_ID env var not set');
    return id;
}

interface AppSyncIdentity {
    claims?: {
        'cognito:groups'?: string[];
    };
}

interface AppSyncEvent {
    arguments: { groupName: string; userId?: string; inGroup?: boolean };
    identity?: AppSyncIdentity;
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

const rawHandler = async (event: AppSyncEvent) => {
    const callerGroups = event.identity?.claims?.['cognito:groups'] ?? [];
    const {groupName, userId, inGroup} = event.arguments;
    const userPoolId = getUserPoolId();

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
        throw new ForbiddenError('Unauthorized: Admin group membership required', {
            reason: 'not_admin',
            targetId: String(userId).slice(0, 128),
            groupName: String(groupName).slice(0, 64),
        });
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

export const handler = withSentry(withForbiddenLogging('setUserGroup', rawHandler));
