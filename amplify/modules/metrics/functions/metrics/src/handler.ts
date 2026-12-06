import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {withForbiddenLogging} from '#shared/forbidden';
import {withSentry} from '#shared/sentry';
import {allGroups, isSelfAssignable} from '#modules/users/auth/groups';
import {listMemberIds} from '#modules/users/auth/cognitoGroups';
import {createMetrics} from './core';

export interface AmplifyFieldEvent {
    typeName: string;
    fieldName: string;
    arguments: Record<string, any>;
    identity?: unknown;
}

const metrics = createMetrics({
    dynamo: createDynamo(createDocumentClient()),
    now: () => new Date(),
    tables: {
        metrics: process.env.METRICS_TABLE!,
        tip: process.env.TIP_TABLE!,
        store: process.env.STORE_TABLE!,
        news: process.env.NEWS_TABLE!,
        comment: process.env.COMMENT_TABLE!,
        tipFavourite: process.env.TIP_FAVOURITE_TABLE!,
        storeFavourite: process.env.STORE_FAVOURITE_TABLE!,
        report: process.env.REPORT_TABLE!,
        suggestion: process.env.SUGGESTION_TABLE!,
        profile: process.env.PROFILE_TABLE!,
    },
    countGroupMembers: async group => (await listMemberIds(group)).length,
    groups: allGroups.filter(isSelfAssignable),
});

/** Every operation this Lambda answers; a new query or mutation of metrics/data.ts needs a case here. */
export const OPERATION_NAMES = ['recordItemView', 'adminMetrics', 'storageMetrics'] as const;

export async function dispatch(event: AmplifyFieldEvent): Promise<boolean | string> {
    switch (event.fieldName) {
        case 'recordItemView': return metrics.recordItemView(event.identity, event.arguments);
        case 'adminMetrics': return metrics.adminMetrics(event.identity);
        case 'storageMetrics': return metrics.storageMetrics(event.identity);
        default: throw new Error(`Unknown operation ${event.fieldName}`);
    }
}

export const handler = withSentry(withForbiddenLogging('metrics', dispatch));
