import {RemovalPolicy, Stack} from 'aws-cdk-lib';
import {AttributeType, BillingMode, Table} from 'aws-cdk-lib/aws-dynamodb';
import type {Function as LambdaFunction} from 'aws-cdk-lib/aws-lambda';

/**
 * The invite codes of the closed beta (layout and rules: invite-store.ts). A plain CDK table in the AUTH stack: the Cognito
 * triggers use it, and the auth stack may not depend on the data stack (data already depends on auth).
 */
let table: Table | undefined;

/** Gives a Lambda the table's name and exactly the DynamoDB actions it needs. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function allowInvites(backend: any, lambda: LambdaFunction, ...actions: string[]): void {
    table ??= new Table(Stack.of(backend.auth.resources.userPool), 'InviteCodeTable', {
        partitionKey: {name: 'code', type: AttributeType.STRING},
        billingMode: BillingMode.PAY_PER_REQUEST,
        // A deploy never deletes a table, on any branch (see the DynamoDB rule in the backend instructions).
        removalPolicy: RemovalPolicy.RETAIN,
        deletionProtection: true,
    });
    table.grant(lambda, ...actions);
    lambda.addEnvironment('INVITES_TABLE', table.tableName);
}
