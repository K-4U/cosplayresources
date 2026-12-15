import {defineModule} from '../AmplifyModule';
import {seedDataFn} from './fn';

export {seedDataFn};

/** Seeded models and the env var that carries each table name. Categories first: the tags point at them. */
export const SEEDED_TABLES = {
    StoreTagCategory: 'STORE_TAG_CATEGORY_TABLE',
    StoreTag: 'STORE_TAG_TABLE',
    TipTagCategory: 'TIP_TAG_CATEGORY_TABLE',
    TipTag: 'TIP_TAG_TABLE',
} as const;

/**
 * Seeds the tag reference data when somebody starts it (Lambda console, Test tab, any event). Not on a schedule and not
 * behind the API: nothing but an IAM principal that may invoke the function can run it.
 */
export const seedData = defineModule({
    name: 'seedData',
    resource: seedDataFn,
    postInit(backend) {
        const lambda = backend.seedData.resources.lambda;
        for (const [model, envName] of Object.entries(SEEDED_TABLES)) {
            const table = backend.data.resources.tables[model];
            table.grantReadWriteData(lambda);
            lambda.addEnvironment(envName, table.tableName);
        }
    },
});
