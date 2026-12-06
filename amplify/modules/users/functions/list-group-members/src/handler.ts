import {withSentry} from '../../../../generic/shared/sentry';
import {listMemberIds} from '../../../auth/cognitoGroups';

interface AppSyncEvent {
    arguments: { groupName: string };
}

export const handler = withSentry(async (event: AppSyncEvent) => listMemberIds(event.arguments.groupName));
