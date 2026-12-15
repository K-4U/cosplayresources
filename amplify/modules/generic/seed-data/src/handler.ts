import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {reportError, withSentry} from '#shared/sentry';
import StoreTagCategory from '../../../featured/seed/data/StoreTagCategory.json';
import StoreTag from '../../../featured/seed/data/StoreTag.json';
import TipTagCategory from '../../../featured/seed/data/TipTagCategory.json';
import TipTag from '../../../featured/seed/data/TipTag.json';
import {seedReferenceData} from './core';

const dynamo = createDynamo(createDocumentClient());

const table = (envName: string) => {
    const name = process.env[envName];
    if (!name) throw new Error(`${envName} env var not set`);
    return name;
};

/** Models in dependency order (categories first), with the table each one is written to. */
const sets = () => [
    {model: 'StoreTagCategory', table: table('STORE_TAG_CATEGORY_TABLE'), rows: StoreTagCategory},
    {model: 'StoreTag', table: table('STORE_TAG_TABLE'), rows: StoreTag},
    {model: 'TipTagCategory', table: table('TIP_TAG_CATEGORY_TABLE'), rows: TipTagCategory},
    {model: 'TipTag', table: table('TIP_TAG_TABLE'), rows: TipTag},
];

/** Started by hand (console Test tab, any event). Answers the counts per model. */
export const handler = withSentry(async () => {
    try {
        const reports = await seedReferenceData(dynamo, sets());
        console.log(JSON.stringify(reports));
        return reports;
    } catch (error) {
        reportError(error, {handler: 'seed-data'});
        throw error;
    }
});
