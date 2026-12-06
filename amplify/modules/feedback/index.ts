import type {AmplifyModule} from '#modules/generic/AmplifyModule';
import {feedback} from './functions/feedback/resource';

/** Every AmplifyModule of the feedback module. backend.ts imports this list; a new function is added here. */
export const feedbackModules: AmplifyModule[] = [
    feedback,
];
