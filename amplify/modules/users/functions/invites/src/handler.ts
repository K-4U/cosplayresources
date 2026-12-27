import {callerOf} from '#shared/caller';
import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {ForbiddenError, withForbiddenLogging} from '#shared/forbidden';
import {withSentry} from '#shared/sentry';
import {createInviteStore, invitesTableName} from '#modules/users/invites/invite-store';
import {answerInvites, type InvitesEvent} from './invites';

const dynamo = createDynamo(createDocumentClient());

const rawHandler = async (event: InvitesEvent) => {
    const caller = callerOf(event.identity);
    // AppSync only lets Admins call these; checked again here so the Lambda never depends on the schema alone.
    if (event.fieldName !== 'checkInvite' && (!caller.sub || !caller.groups.includes('Admin'))) {
        throw new ForbiddenError('Unauthorized: Admin only', {reason: 'not_admin'});
    }
    return answerInvites(createInviteStore(dynamo, invitesTableName()), event, caller.sub);
};

export const handler = withSentry(withForbiddenLogging('invites', rawHandler));
