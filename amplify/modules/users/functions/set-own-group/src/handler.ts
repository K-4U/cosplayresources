import {writeGroupAudit} from '#shared/audit';
import {callerOf} from '#shared/caller';
import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {bumpGroup} from '#shared/metric-counters';
import {ForbiddenError, withForbiddenLogging} from '#shared/forbidden';
import {reportError, withSentry} from '#shared/sentry';
import {isSelfAssignable} from '#modules/users/auth/groups';
import {applyMembership, syncPublicGroups} from '#modules/users/auth/cognitoGroups';

const dynamo = createDynamo(createDocumentClient());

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

    const wasInGroup = callerGroups.includes(groupName);
    const username = await applyMembership(callerId, groupName, inGroup);
    await writeGroupAudit(dynamo, process.env.AUDIT_TABLE!, {
        actor: {sub: callerId, name: callerOf(event.identity).name},
        target: {userId: callerId, label: username},
        groupName,
        inGroup,
    });
    await syncPublicGroups(dynamo, process.env.PROFILE_TABLE!, callerId, username);
    // Only a real change counts, and a failed counter must not fail the opt-in.
    if (wasInGroup !== inGroup) {
        try {
            await bumpGroup(dynamo, process.env.METRICS_TABLE!, new Date(), groupName, inGroup ? 'joins' : 'leaves');
        } catch (error) {
            reportError(error, {handler: 'setOwnGroup', stage: 'metrics'});
        }
    }
    return true;
};

export const handler = withSentry(withForbiddenLogging('setOwnGroup', rawHandler));
