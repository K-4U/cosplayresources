import type {Feedback, FeedbackItem, FeedbackResult} from './core';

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

/**
 * Every operation this Lambda answers. A new mutation or query of the schema needs a case here (a test checks it).
 * `reopenStore`, `unpublishStore` and `unpublishTip` come from the Store and Tip adapters (`feedback.operations`), the rest are generic.
 */
export const OPERATION_NAMES = [
    'reportTarget', 'suggestEdit', 'decideReport', 'decideSuggestion', 'reopenStore', 'unpublishStore', 'unpublishTip',
    'dismissFeedback', 'targetFeedback', 'reviewQueue',
] as const;

export async function dispatch(feedback: Feedback, event: AmplifyFieldEvent): Promise<FeedbackResult | FeedbackItem[] | boolean> {
    const {identity, arguments: args} = event;
    switch (event.fieldName) {
        case 'reportTarget': return feedback.reportTarget(identity, args);
        case 'suggestEdit': return feedback.suggestEdit(identity, args);
        case 'decideReport': return feedback.decideReport(identity, args);
        case 'decideSuggestion': return feedback.decideSuggestion(identity, args);
        case 'dismissFeedback': return feedback.dismissFeedback(identity, args);
        case 'targetFeedback': return feedback.targetFeedback(identity, args);
        case 'reviewQueue': return feedback.reviewQueue(identity, args);
        default: {
            // The adapters' own operations (a module-specific mutation of the schema).
            const operation = Object.hasOwn(feedback.operations, event.fieldName) ? feedback.operations[event.fieldName] : undefined;
            if (!operation) throw new Error(`Unknown operation ${event.fieldName}`);
            return operation(identity, args);
        }
    }
}
