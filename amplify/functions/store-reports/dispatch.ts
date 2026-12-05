import type {FeedbackItem, FeedbackResult, StoreReports} from './reports';

/**
 * Amplify hands a custom mutation's Lambda `{typeName, fieldName, arguments, identity}`, not the AppSync resolver event
 * with `info` (the same shape as store-locations): the operation is picked by `event.fieldName`.
 */
export interface AmplifyFieldEvent {
    typeName: string;
    fieldName: string;
    arguments: Record<string, any>;
    identity?: unknown;
}

/** Every operation this Lambda answers. A new mutation or query of the schema needs a case here (a test checks it). */
export const OPERATION_NAMES = [
    'reportStore', 'suggestStoreEdit', 'decideReport', 'decideSuggestion', 'reopenStore', 'unpublishStore',
    'dismissFeedback', 'storeFeedback', 'reviewQueue',
] as const;

export async function dispatch(reports: StoreReports, event: AmplifyFieldEvent): Promise<FeedbackResult | FeedbackItem[] | boolean> {
    const {identity, arguments: args} = event;
    switch (event.fieldName) {
        case 'reportStore': return reports.reportStore(identity, args);
        case 'suggestStoreEdit': return reports.suggestStoreEdit(identity, args);
        case 'decideReport': return reports.decideReport(identity, args);
        case 'decideSuggestion': return reports.decideSuggestion(identity, args);
        case 'reopenStore': return reports.reopenStore(identity, args);
        case 'unpublishStore': return reports.unpublishStore(identity, args);
        case 'dismissFeedback': return reports.dismissFeedback(identity, args);
        case 'storeFeedback': return reports.storeFeedback(identity, args);
        case 'reviewQueue': return reports.reviewQueue(identity);
        default: throw new Error(`Unknown operation ${event.fieldName}`);
    }
}
