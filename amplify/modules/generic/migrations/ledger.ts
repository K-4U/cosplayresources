import {RemovalPolicy, Stack} from 'aws-cdk-lib';
import {AttributeType, BillingMode, type ITable, Table} from 'aws-cdk-lib/aws-dynamodb';
import {StringParameter} from 'aws-cdk-lib/aws-ssm';
import {Construct} from 'constructs';
import {migrationParameter} from './parameter';

/**
 * What the data migrations (README.md) need in AWS: the ledger table of `ddb-migration-tools` (applied migrations and the run
 * lock) and an SSM parameter with the physical table names. The names are not in `amplify_outputs.json`: that file ships to the
 * browser.
 */
export class MigrationLedger extends Construct {
    constructor(scope: Construct, id: string, tables: Record<string, ITable>) {
        super(scope, id);

        const ledger = new Table(this, 'Table', {
            partitionKey: {name: 'pk', type: AttributeType.STRING},
            sortKey: {name: 'sk', type: AttributeType.STRING},
            billingMode: BillingMode.PAY_PER_REQUEST,
            // Losing the ledger would run every migration again.
            pointInTimeRecoverySpecification: {pointInTimeRecoveryEnabled: true},
            // A deploy never deletes a table, on any branch (see the DynamoDB rule in the backend instructions).
            removalPolicy: RemovalPolicy.RETAIN,
            deletionProtection: true,
        });

        // `ampx` passes the identifier of the backend to the CDK app as context.
        const context = (key: string): string => {
            const value = this.node.tryGetContext(key);
            if (!value) throw new Error(`CDK context ${key} is missing: deploy through ampx`);
            return value;
        };
        new StringParameter(this, 'Config', {
            parameterName: migrationParameter(context('amplify-backend-namespace'), context('amplify-backend-name')),
            description: 'Table names for the data migrations',
            stringValue: Stack.of(this).toJsonString({
                ledgerTable: ledger.tableName,
                tables: Object.fromEntries(Object.entries(tables).map(([model, table]) => [model, table.tableName])),
            }),
        });
    }
}
