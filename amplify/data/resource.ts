import {a, type ClientSchema, defineData} from '@aws-amplify/backend';
import {defineModule} from '#modules/generic/AmplifyModule';
import {notificationsFn} from '#modules/notifications/functions/notifications/fn';
import {usersData} from '#modules/users/data';
import {storesData} from '#modules/stores/data';
import {tipsData} from '#modules/tips/data';
import {newsData} from '#modules/news/data';
import {commentsData} from '#modules/comments/data';
import {featuredData} from '#modules/featured/data';
import {notificationsData} from '#modules/notifications/data';
import {feedbackData} from '#modules/feedback/data';
import {metricsData} from '#modules/metrics/data';
import {genericData} from '#modules/generic/data';

/**
 * The COMPOSER: the one place that turns the per-module data fragments (`amplify/modules/<module>/data.ts`) into the schema.
 * Models and operations live next to the module that owns them; this file only spreads them into a single
 * `a.schema({...})` (relationships `a.belongsTo` / `a.hasMany` and `a.ref` point at model NAMES, so everything has to be in
 * the same schema before `ClientSchema` is inferred). A new module adds its fragment here and nowhere else.
 */
export const schema = a.schema({
  ...usersData,
  ...storesData,
  ...tipsData,
  ...newsData,
  ...commentsData,
  ...featuredData,
  ...notificationsData,
  ...feedbackData,
  ...metricsData,
  ...genericData,
}).authorization(allow => [
  // The notifications Lambda creates and stamps Notification rows through AppSync (so subscriptions fire). IAM only.
  allow.resource(notificationsFn).to(['mutate']),
]);

type GeneratedSchema = ClientSchema<typeof schema>;

export type Schema = GeneratedSchema & {
  Tag: GeneratedSchema['StoreTag'];
};

export const data = defineModule({
  name: 'data',
  resource: defineData({
    schema,
    authorizationModes: {
      defaultAuthorizationMode: 'apiKey',
      apiKeyAuthorizationMode: {
        expiresInDays: 30,
      },
    },
    // AppSync -> CloudWatch Logs. Verbose on purpose: logs queries, variables (parameters) and per-field detail,
    // which contain user data. Keep retention short and CloudWatch access limited to those who need it.
    logging: {
      excludeVerboseContent: false,
      fieldLogLevel: 'all',
      retention: '1 week',
    },
  }),
});
