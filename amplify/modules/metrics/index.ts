import type {AmplifyModule} from '#modules/generic/AmplifyModule';
import {metrics} from './functions/metrics/resource';
import {metricsCollector} from './functions/metrics-collector/resource';
import {storageMetrics} from './functions/storage-metrics/resource';

/** Every AmplifyModule of the metrics module. backend.ts imports this list; a new function is added here. */
export const metricsModules: AmplifyModule[] = [
    metrics,
    metricsCollector,
    storageMetrics,
];
