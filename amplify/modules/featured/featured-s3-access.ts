import {Effect, PolicyStatement} from 'aws-cdk-lib/aws-iam';
import type {IFunction} from 'aws-cdk-lib/aws-lambda';
import type {IBucket} from 'aws-cdk-lib/aws-s3';

/**
 * Least-privilege S3 access for the featured-cosplay Lambdas: the given object actions on `featured/*` only, plus
 * s3:ListBucket restricted to that prefix. (`bucket.grantReadWrite` would cover profile-pics/, screenshots/, public/ too.)
 */
export function grantFeaturedBucketAccess(lambda: IFunction, bucket: IBucket, objectActions: string[]): void {
    lambda.addToRolePolicy(new PolicyStatement({
        effect: Effect.ALLOW,
        actions: objectActions,
        resources: [bucket.arnForObjects('featured/*')],
    }));
    lambda.addToRolePolicy(new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ['s3:ListBucket'],
        resources: [bucket.bucketArn],
        conditions: {StringLike: {'s3:prefix': ['featured/*']}},
    }));
}
