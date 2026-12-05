import {Duration, Stack} from 'aws-cdk-lib';
import {Alarm, ComparisonOperator, TreatMissingData} from 'aws-cdk-lib/aws-cloudwatch';
import {EventBus, Rule} from 'aws-cdk-lib/aws-events';
import {SqsQueue} from 'aws-cdk-lib/aws-events-targets';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import type {Function as LambdaFunction} from 'aws-cdk-lib/aws-lambda';
import {SqsEventSource} from 'aws-cdk-lib/aws-lambda-event-sources';
import {Queue} from 'aws-cdk-lib/aws-sqs';
import {defineModule} from '../../../generic/AmplifyModule';
import {NOTIFICATION_EVENT_SOURCE} from '../../../generic/shared/notify';
import {notificationsFn} from './fn';
import {NOTIFICATION_TARGET_INDEX} from './src/ports';

export {notificationsFn};

/** The bus, created in the notifications module's postInit and read by `allowNotifying`. */
let notificationBus: EventBus | undefined;

/**
 * `notify()` -> EventBridge bus -> rule -> SQS queue (+ DLQ) -> this Lambda. Standard queue, so the Lambda is
 * idempotent (row id = hash of event + recipient). A message that fails 5 times lands in the DLQ, which has an alarm.
 * The bus is per backend (not the account's default bus) so a sandbox never feeds the production queue.
 */
export const notifications = defineModule({
    name: 'notifications',
    resource: notificationsFn,
    postInit(backend) {
        const lambda = backend.notifications.resources.lambda;
        const stack = Stack.of(lambda);
        const tables = backend.data.resources.tables;

        notificationBus = new EventBus(stack, 'NotificationBus');
        const dlq = new Queue(stack, 'NotificationDlq', {retentionPeriod: Duration.days(14)});
        const queue = new Queue(stack, 'NotificationQueue', {
            // Longer than the function timeout, as Lambda requires of an SQS event source.
            visibilityTimeout: Duration.seconds(180),
            deadLetterQueue: {queue: dlq, maxReceiveCount: 5},
        });
        new Rule(stack, 'NotificationRule', {
            eventBus: notificationBus,
            eventPattern: {source: [NOTIFICATION_EVENT_SOURCE]},
            targets: [new SqsQueue(queue)],
        });
        lambda.addEventSource(new SqsEventSource(queue, {batchSize: 10, reportBatchItemFailures: true}));

        // A dead notification must not be silent.
        new Alarm(stack, 'NotificationDlqAlarm', {
            metric: dlq.metricApproximateNumberOfMessagesVisible({period: Duration.minutes(5)}),
            threshold: 1,
            evaluationPeriods: 1,
            comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
            treatMissingData: TreatMissingData.NOT_BREACHING,
            alarmDescription: 'Notifications failed 5 times and were parked in the dead-letter queue.',
        });

        // Reads the recipient's switches and the staff rows of a target; rows are written through AppSync (below).
        tables['ModuleSettings'].grantReadData(lambda);
        tables['Notification'].grantReadData(lambda);
        lambda.addToRolePolicy(new PolicyStatement({
            actions: ['dynamodb:Query'],
            resources: [`${tables['Notification'].tableArn}/index/${NOTIFICATION_TARGET_INDEX}`],
        }));
        lambda.addToRolePolicy(new PolicyStatement({
            actions: ['cognito-idp:ListUsersInGroup'],
            resources: [backend.auth.resources.userPool.userPoolArn],
        }));

        // Notification rows expire after 90 days (`expiresAt`, epoch seconds).
        backend.data.resources.cfnResources.amplifyDynamoDbTables['Notification'].timeToLiveAttribute = {
            attributeName: 'expiresAt',
            enabled: true,
        };

        lambda.addEnvironment('MODULE_SETTINGS_TABLE', tables['ModuleSettings'].tableName);
        lambda.addEnvironment('NOTIFICATION_TABLE', tables['Notification'].tableName);
        lambda.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);
        // The AppSync endpoint is not set here: `allow.resource(notificationsFn)` in data/resource.ts grants appsync:GraphQL on
        // the mutations AND makes Amplify add AMPLIFY_DATA_GRAPHQL_ENDPOINT (see `appSyncClientFromEnv`).
    },
});

/**
 * Lets a producer Lambda call `notify()` / `markHandled()`: sets NOTIFICATION_BUS_NAME and grants events:PutEvents on
 * the bus. backend.ts calls it for every module that declares `notifies: true` in its defineModule, after all postInit
 * callbacks ran (the bus is created in the notifications module's postInit).
 * The producer must be in the same resource group (`resourceGroupName: 'data'`) so no cross-stack reference forms.
 */
export function allowNotifying(lambda: LambdaFunction): void {
    if (!notificationBus) throw new Error('allowNotifying() needs the notifications module to be initialised first');
    notificationBus.grantPutEventsTo(lambda);
    lambda.addEnvironment('NOTIFICATION_BUS_NAME', notificationBus.eventBusName);
}
