import {writeGroupAudit} from '#shared/audit';
import {callerOf} from '#shared/caller';
import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {ForbiddenError, withForbiddenLogging} from '#shared/forbidden';
import {withSentry} from '#shared/sentry';
import {applyMembership, describeMfa, syncPublicGroups} from '#modules/users/auth/cognitoGroups';
import {isStaffGroup, MFA_REQUIRED, mayHoldStaffRole} from '#modules/users/auth/mfa';

const dynamo = createDynamo(createDocumentClient());

interface AppSyncEvent {
    arguments: { groupName: string; userId: string; inGroup: boolean };
    identity?: unknown;
}

const rawHandler = async (event: AppSyncEvent) => {
    const caller = callerOf(event.identity);
    const {groupName, userId, inGroup} = event.arguments;

    if (!caller.groups.includes('Admin')) {
        throw new ForbiddenError('Unauthorized: Admin group membership required', {
            reason: 'not_admin',
            targetId: String(userId).slice(0, 128),
            groupName: String(groupName).slice(0, 64),
        });
    }

    // A staff role needs two-step verification first (or no password login at all): see `auth/mfa.ts`.
    if (inGroup && isStaffGroup(groupName)) {
        const {facts} = await describeMfa(userId);
        if (!mayHoldStaffRole(facts)) {
            throw new ForbiddenError(MFA_REQUIRED, {
                reason: 'mfa_required',
                targetId: String(userId).slice(0, 128),
                groupName: String(groupName).slice(0, 64),
            });
        }
    }

    const username = await applyMembership(userId, groupName, inGroup);
    await writeGroupAudit(dynamo, process.env.AUDIT_TABLE!, {
        actor: {sub: caller.sub ?? 'unknown', name: caller.name},
        target: {userId, label: username},
        groupName,
        inGroup,
    });
    await syncPublicGroups(dynamo, process.env.PROFILE_TABLE!, userId, username);
    return true;
};

export const handler = withSentry(withForbiddenLogging('setUserGroup', rawHandler));
