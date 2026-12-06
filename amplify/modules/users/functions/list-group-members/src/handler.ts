import {withSentry} from '#shared/sentry';
import {listMemberIds} from '#modules/users/auth/cognitoGroups';

interface AppSyncEvent {
    arguments: { groupName: string };
}

export const handler = withSentry(async (event: AppSyncEvent) => listMemberIds(event.arguments.groupName));
