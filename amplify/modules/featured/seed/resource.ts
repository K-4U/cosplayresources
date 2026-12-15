import * as fs from 'fs'
import * as path from 'path'
import {fileURLToPath} from 'url'
import {AwsCustomResource, AwsCustomResourcePolicy, PhysicalResourceId} from 'aws-cdk-lib/custom-resources'
import {Effect, PolicyStatement} from 'aws-cdk-lib/aws-iam'
import {toDynamoItem} from './dynamo-marshal'
import {configureFeaturedPlaceholderDeployment} from './placeholder-deployment'

/**
 * Splits an array into sub-arrays of at most `size` items.
 * DynamoDB transactWriteItems is capped at 100 requests per call.
 */
function chunk<T>(arr: T[], size: number): T[][] {
    const result: T[][] = []
    for (let i = 0; i < arr.length; i += size) {
        result.push(arr.slice(i, i + size))
    }
    return result
}

const BATCH_SIZE = 100

/**
 * Models whose seed rows (and the matching S3 placeholder images) are demo content: they must only ever be
 * deployed into `ampx sandbox` environments, never into branch/production backends. Only these are seeded on deploy;
 * the tag reference data (the other JSON files in `data/`) is seeded by hand with the `seed-data` Lambda.
 */
const SANDBOX_ONLY_MODELS = new Set(['FeaturedCosplay'])

/**
 * CDK context key set by the Amplify deployment engine: 'sandbox' (ampx sandbox), 'branch' (Amplify Hosting
 * branch deploys, including main/production) or 'standalone'. Mirrors CDKContextKey.DEPLOYMENT_TYPE in
 * @aws-amplify/platform-core.
 */
const DEPLOYMENT_TYPE_CONTEXT_KEY = 'amplify-backend-type'
const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data')

/**
 * Registers DynamoDB seed data for the demo models (`SANDBOX_ONLY_MODELS`) among the JSON files in `amplify/modules/featured/seed/data/`.
 *
 * File naming convention: the JSON filename (without extension) must exactly match
 * the Amplify model name as it appears in `backend.data.resources.tables`.
 * Example: `Store.json` → seeds the `Store` table.
 *
 * Each JSON file must contain a top-level array of flat objects.
 * Items MUST include all required DynamoDB key attributes and Amplify metadata:
 * [{ "id": "abc", "__typename": "MyModel", "createdAt": "...", "updatedAt": "...", ... }]
 *
 * Both `onCreate` and `onUpdate` fire the same transactWriteItems so that
 * `ampx sandbox` hotswaps re-seed correctly without CloudFormation conflicts.
 *
 * Uses transactWriteItems (not batchWriteItem) so the table name is passed as a
 * VALUE not an object KEY — required for CDK token resolution to work correctly.
 *
 * The models listed in SANDBOX_ONLY_MODELS (currently `FeaturedCosplay`) are the only ones seeded, and only when the backend is deployed
 * by `ampx sandbox`; the same gate controls the placeholder image deployment (see placeholder-deployment.ts).
 *
 * Call this from `amplify/backend.ts` after `defineBackend()` and all `postInit` hooks:
 *   import { configureDataSeeding } from './custom-seed/resource'
 *   configureDataSeeding(backend)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function configureDataSeeding(backend: any): void {
    if (!fs.existsSync(DATA_DIR)) {
        console.warn('[seed] Data directory not found — skipping seeding:', DATA_DIR)
        return
    }

    const isSandbox = backend.stack.node.tryGetContext(DEPLOYMENT_TYPE_CONTEXT_KEY) === 'sandbox'
    const files = fs.readdirSync(DATA_DIR)
        .filter(f => f.endsWith('.json'))
        .filter(f => SANDBOX_ONLY_MODELS.has(path.basename(f, '.json')))
        .filter(() => isSandbox)

    if (files.length === 0) {
        console.warn('[seed] No JSON files found in', DATA_DIR)
        return
    }

    // Create an isolated stack so seed constructs don't pollute the data stack.
    const seedStack = backend.createStack('seed')

    for (const file of files) {
        const modelName = path.basename(file, '.json')
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const table = (backend.data.resources.tables as Record<string, any>)[modelName]

        if (!table) {
            console.warn(`[seed] No DynamoDB table found for model "${modelName}" — skipping ${file}`)
            continue
        }

        let items: Record<string, unknown>[]
        try {
            items = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf-8'))
        } catch (err) {
            console.error(`[seed] Failed to parse ${file}:`, err)
            continue
        }

        if (!Array.isArray(items) || items.length === 0) {
            console.warn(`[seed] ${file} is empty or not an array — skipping`)
            continue
        }

        const batches = chunk(items, BATCH_SIZE)

        for (let i = 0; i < batches.length; i++) {
            // transactWriteItems takes TableName as a VALUE (not an object key),
            // which allows CDK tokens to resolve correctly at deployment time.
            const transactItems = batches[i].map(item => ({
                Put: {
                    TableName: table.tableName,
                    Item: toDynamoItem(item),
                },
            }))

            const seedAction = {
                service: 'DynamoDB',
                action: 'transactWriteItems',
                parameters: {TransactItems: transactItems},
                // Static ID per chunk — prevents CloudFormation conflicts on hotswap
                physicalResourceId: PhysicalResourceId.of(`${modelName}_chunk_${i}`),
            }

            new AwsCustomResource(seedStack, `Seed_${modelName}_${i}`, {
                onCreate: seedAction,
                onUpdate: seedAction,
                policy: AwsCustomResourcePolicy.fromStatements([
                    new PolicyStatement({
                        effect: Effect.ALLOW,
                        actions: ['dynamodb:PutItem'],
                        resources: [table.tableArn],
                    }),
                ]),
            })
        }
    }

    if (isSandbox) {
        configureFeaturedPlaceholderDeployment(backend, seedStack)
    }
}
