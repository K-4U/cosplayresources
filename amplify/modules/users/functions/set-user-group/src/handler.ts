import {ForbiddenError, withForbiddenLogging} from '../../../../generic/shared/forbidden';
import {withSentry} from '../../../../generic/shared/sentry';
import {applyMembership} from '../../../auth/cognitoGroups';

interface AppSyncEvent {
    arguments: { groupName: string; userId: string; inGroup: boolean };
    identity?: { claims?: { 'cognito:groups'?: string[] } };
}

const rawHandler = async (event: AppSyncEvent) => {
    const callerGroups = event.identity?.claims?.['cognito:groups'] ?? [];
    const {groupName, userId, inGroup} = event.arguments;

    if (!callerGroups.includes('Admin')) {
        throw new ForbiddenError('Unauthorized: Admin group membership required', {
            reason: 'not_admin',
            targetId: String(userId).slice(0, 128),
            groupName: String(groupName).slice(0, 64),
        });
    }

    await applyMembership(userId, groupName, inGroup);
    return true;
};

export const handler = withSentry(withForbiddenLogging('setUserGroup', rawHandler));
