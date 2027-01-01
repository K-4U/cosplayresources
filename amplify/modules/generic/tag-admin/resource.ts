import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';
import {tagAdminFn} from './fn';

export {tagAdminFn};

/** What the Lambda may do with each table, and the env var that carries its name. */
const TABLES: Record<string, {env: string; actions: string[]}> = {
    StoreTag: {env: 'STORE_TAG_TABLE', actions: ['GetItem', 'UpdateItem']},
    TipTag: {env: 'TIP_TAG_TABLE', actions: ['GetItem', 'UpdateItem']},
    Store: {env: 'STORE_TABLE', actions: ['Scan', 'GetItem', 'UpdateItem']},
    Tip: {env: 'TIP_TABLE', actions: ['Scan', 'GetItem', 'UpdateItem']},
    Draft: {env: 'DRAFT_TABLE', actions: ['Scan', 'GetItem', 'UpdateItem']},
    Suggestion: {env: 'SUGGESTION_TABLE', actions: ['Scan', 'GetItem', 'UpdateItem']},
    MaterialMapping: {env: 'MATERIAL_MAPPING_TABLE', actions: ['Scan', 'UpdateItem', 'DeleteItem']},
    AuditLog: {env: 'AUDIT_TABLE', actions: ['PutItem']},
};

/** Merging and deleting store and tip tags, for Admins. */
export const tagAdmin = defineModule({
    name: 'tagAdmin',
    resource: tagAdminFn,
    postInit(backend) {
        const lambda = backend.tagAdmin.resources.lambda;
        for (const [model, {env, actions}] of Object.entries(TABLES)) {
            const table = backend.data.resources.tables[model];
            lambda.addToRolePolicy(new PolicyStatement({actions: actions.map(action => `dynamodb:${action}`), resources: [table.tableArn]}));
            lambda.addEnvironment(env, table.tableName);
        }
    },
});
