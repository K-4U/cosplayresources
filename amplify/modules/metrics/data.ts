import {a} from '@aws-amplify/backend';
import {metricsFn} from './functions/metrics/fn';

/**
 * Data fragment of the metrics module: no models (the counters live in a plain table only the metrics Lambdas touch),
 * just the page-view write and the two staff queries. The queries return JSON strings shaped like
 * `src/modules/metrics/types.ts`. Decisions: brainstorms/2026-12-06-site-metrics.md.
 */
export const metricsData = {
  // One public detail-page open of a tip, store or news item (guests and members). The Lambda ignores staff and
  // anything not published; nothing about the visitor is stored.
  recordItemView: a.mutation()
      .arguments({entityType: a.string().required(), entityId: a.id().required()})
      .returns(a.boolean())
      .handler(a.handler.function(metricsFn))
      .authorization(allow => [allow.publicApiKey(), allow.authenticated()]),

  adminMetrics: a.query()
      .returns(a.json())
      .handler(a.handler.function(metricsFn))
      .authorization(allow => [allow.group('Admin'), allow.group('Moderator')]),

  storageMetrics: a.query()
      .returns(a.json())
      .handler(a.handler.function(metricsFn))
      .authorization(allow => [allow.group('Admin')]),
};
