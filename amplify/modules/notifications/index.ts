import type {AmplifyModule} from '#modules/generic/AmplifyModule';
import {notifications} from './functions/notifications/resource';
import {engagementNotifier} from './functions/engagement-notifier/resource';

export {allowNotifying} from './functions/notifications/resource';

/**
 * Every AmplifyModule of the notifications module: the delivery Lambda (bus -> queue -> rows) and the engagement
 * notifier. backend.ts imports this list and calls `allowNotifying` for every module, anywhere, that declares
 * `notifies: true` (see AmplifyModule), so a new producer never touches this file or backend.ts.
 */
export const notificationsModules: AmplifyModule[] = [
    notifications,
    engagementNotifier,
];
