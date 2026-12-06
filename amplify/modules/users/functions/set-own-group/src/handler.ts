import {ForbiddenError, withForbiddenLogging} from '../../../../generic/shared/forbidden';
import {withSentry} from '../../../../generic/shared/sentry';
import {isSelfAssignable} from '../../../auth/groups';
import {applyMembership} from '../../../auth/cognitoGroups';

interface AppSyncEvent {
    arguments: { groupName: string; inGroup: boolean };
    identity?: { sub?: string; claims?: { 'cognito:groups'?: string[] } };
}

const rawHandler = async (event: AppSyncEvent) => {
    const callerGroups = event.identity?.claims?.['cognito:groups'] ?? [];
    const callerId = event.identity?.sub;
    const {groupName, inGroup} = event.arguments;

    if (!callerId || !callerGroups.includes('User')) {
        throw new ForbiddenError('Unauthorized: sign in required', {reason: 'not_signed_in', groupName: String(groupName).slice(0, 64)});
    }
    if (!isSelfAssignable(groupName)) {
        throw new ForbiddenError('Unauthorized: group is not self-assignable', {
            reason: 'group_not_self_assignable',
            targetId: callerId.slice(0, 128),
            groupName: String(groupName).slice(0, 64),
        });
    }

    await applyMembership(callerId, groupName, inGroup);
    return true;
};

export const handler = withSentry(withForbiddenLogging('setOwnGroup', rawHandler));
