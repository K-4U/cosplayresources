import {Duration} from 'aws-cdk-lib';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {StartingPosition} from 'aws-cdk-lib/aws-lambda';
import {DynamoEventSource} from 'aws-cdk-lib/aws-lambda-event-sources';
import {defineModule} from '#modules/generic/AmplifyModule';
import {schema} from '../../../../data/resource';
import {auditedModels, stampMutationPipelines} from '../../stamp';
import {auditStreamFn} from './fn';

export {auditStreamFn};

/**
 * The audit trail of everything the browser writes straight to a table: table streams -> this Lambda -> `AuditLog`.
 * No client can write the audit log (it is read-only for staff), and what a stream record cannot say (who did it) is
 * never taken from a client. Writes the AuditLog and queries it (a change a transactional Lambda already audited is skipped).
 */
export const auditStream = defineModule({
    name: 'auditStream',
    resource: auditStreamFn,
    postInit(backend) {
        const lambda = backend.auditStream.resources.lambda;
        const tables = backend.data.resources.tables;

        // The actor of a direct write: an AppSync function stamps `lastModifiedBy` with the caller's sub (see stamp.ts).
        const models = auditedModels((schema as any).transform().schema);
        stampMutationPipelines(backend.data.resources.cfnResources, models);

        const auditTable = tables['AuditLog'];
        auditTable.grantWriteData(lambda);
        lambda.addToRolePolicy(new PolicyStatement({
            actions: ['dynamodb:Query'],
            resources: [auditTable.tableArn, `${auditTable.tableArn}/index/*`],
        }));
        lambda.addEnvironment('AUDIT_TABLE', auditTable.tableName);

        lambda.addToRolePolicy(new PolicyStatement({actions: ['dynamodb:GetItem'], resources: [tables['Profile'].tableArn]}));

        lambda.addEnvironment('PROFILE_TABLE', tables['Profile'].tableName);

        for (const model of models) {
            lambda.addEventSource(new DynamoEventSource(tables[model], {
                startingPosition: StartingPosition.LATEST,
                batchSize: 10,
                maxBatchingWindow: Duration.seconds(1),
                retryAttempts: 3,
                reportBatchItemFailures: true,
            }));
        }
    },
});
