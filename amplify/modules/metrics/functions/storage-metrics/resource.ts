import {Effect, PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';
import {metricsTable} from '../../metrics-table';
import {storageMetricsFn} from './fn';

export {storageMetricsFn};

/** Daily: counts the storage bucket (bytes and objects per category, member and tip) into the counter table. */
export const storageMetrics = defineModule({
    name: 'storageMetrics',
    resource: storageMetricsFn,
    postInit(backend) {
        const lambda = backend.storageMetrics.resources.lambda;
        const tables = backend.data.resources.tables;
        const bucket = backend.storage.resources.bucket;
        const counters = metricsTable(lambda);

        // Lists the bucket (keys and sizes) and reads each file's metadata (the uploader) with HeadObject; never the content, never writes.
        lambda.addToRolePolicy(new PolicyStatement({effect: Effect.ALLOW, actions: ['s3:ListBucket'], resources: [bucket.bucketArn]}));
        lambda.addToRolePolicy(new PolicyStatement({effect: Effect.ALLOW, actions: ['s3:GetObject'], resources: ['profile-pics/*', 'public/tips/images/*', 'featured/*'].map(prefix => `${bucket.bucketArn}/${prefix}`)}));
        lambda.addEnvironment('BUCKET_NAME', bucket.bucketName);

        counters.grant(lambda, 'dynamodb:PutItem');
        lambda.addEnvironment('METRICS_TABLE', counters.tableName);

        for (const [model, envName] of [['Tip', 'TIP_TABLE'], ['Draft', 'DRAFT_TABLE'], ['Profile', 'PROFILE_TABLE']] as const) {
            tables[model].grantReadData(lambda);
            lambda.addEnvironment(envName, tables[model].tableName);
        }
    },
});
