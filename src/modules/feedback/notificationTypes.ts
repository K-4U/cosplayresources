import type {NotificationTypeDeclaration} from '../notifications/declarations'

/**
 * The notification types of reports and suggested edits, the same for every module that takes them
 * (`feedbackNotificationTypes` is spread into the module's own `defineNotifications`). PURE TypeScript, relative imports
 * only: the notifications Lambda and `notify()` import this by path, like every `notifications.ts`.
 *
 * - `reportReceived` / `suggestionReceived`: somebody reported / suggested a change to something of yours; you may decide it.
 * - `reportFiled` / `suggestionFiled`: staff alerts for the module's review queue (one row per Admin / Moderator).
 * - `reportDecided` / `suggestionDecided`: the answer to what you filed. Moderation outcomes are always on.
 *
 * Params hold codes and ids only, never user-written text: the name of the thing is looked up from the target id.
 * A module that already has types of the same names for another flow (the stores' shop branches use `reportFiled`,
 * `suggestionFiled` and `suggestionDecided`) shares them: the params of the other flow stay valid (everything it
 * does not send is optional) and its texts are variants (`<type>.<targetKind>`, or the decision) of the same type.
 */
export function feedbackNotificationTypes(options: {
    /** Where the thing lives: the link of the notifications about it. */
    targetLink: (id: string) => string
    /** The module's review queue: the link of the staff alerts. */
    reviewLink: string
}) {
    const toTarget = (target: { readonly id: string }) => options.targetLink(target.id)
    const toReview = () => options.reviewLink
    return {
        reportDecided: {
            category: 'outcome',
            audience: 'user',
            mutable: false,
            params: {outcome: 'string'},
            link: toTarget,
        },
        suggestionDecided: {
            category: 'outcome',
            audience: 'user',
            mutable: false,
            params: {decision: 'string', field: 'string?', reason: 'string?'},
            link: toTarget,
        },
        reportReceived: {
            category: 'engagement',
            audience: 'user',
            mutable: true,
            params: {reason: 'string'},
            link: toTarget,
        },
        suggestionReceived: {
            category: 'engagement',
            audience: 'user',
            mutable: true,
            params: {field: 'string'},
            link: toTarget,
        },
        reportFiled: {
            category: 'staff',
            audience: 'staff',
            mutable: true,
            params: {reason: 'string'},
            link: toReview,
        },
        suggestionFiled: {
            category: 'staff',
            audience: 'staff',
            mutable: true,
            params: {field: 'string?'},
            link: toReview,
        },
    } as const satisfies Readonly<Record<string, NotificationTypeDeclaration>>
}
