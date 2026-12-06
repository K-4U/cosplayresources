import type {AmplifyModule} from '#modules/generic/AmplifyModule';
import {softDeleteComment} from './functions/soft-delete-comment/resource';
import {commentNotifier} from './functions/comment-notifier/resource';

/** Every AmplifyModule of the comments module. backend.ts imports this list; a new function is added here. */
export const commentsModules: AmplifyModule[] = [
    softDeleteComment,
    commentNotifier,
];
