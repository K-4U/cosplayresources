import {RemovalPolicy, Stack} from 'aws-cdk-lib';
import {AttributeType, BillingMode, Table} from 'aws-cdk-lib/aws-dynamodb';
import type {IFunction} from 'aws-cdk-lib/aws-lambda';

/**
 * The one counter table of the metrics module (layout: generic/shared/metric-counters.ts). A plain CDK table, not an
 * Amplify model: only the metrics Lambdas touch it. Created once, in the stack of the first Lambda that asks.
 */
let table: Table | undefined;

export function metricsTable(anchor: IFunction): Table {
    table ??= new Table(Stack.of(anchor), 'MetricsTable', {
        partitionKey: {name: 'pk', type: AttributeType.STRING},
        sortKey: {name: 'sk', type: AttributeType.STRING},
        billingMode: BillingMode.PAY_PER_REQUEST,
        // Counters are kept for good on production; other branches are throwaway.
        removalPolicy: process.env.AWS_BRANCH === 'main' ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    });
    return table;
}
