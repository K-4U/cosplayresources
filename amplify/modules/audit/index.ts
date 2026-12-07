import type {AmplifyModule} from '#modules/generic/AmplifyModule';
import {auditStream} from './functions/audit-stream/resource';

/** Every AmplifyModule of the audit module. backend.ts imports this list; a new function is added here. */
export const auditModules: AmplifyModule[] = [
    auditStream,
];
