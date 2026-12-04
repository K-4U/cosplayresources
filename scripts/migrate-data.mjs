#!/usr/bin/env node
/**
 * One-off copy of the Amplify-managed DynamoDB tables into the CDK-owned tables.
 *
 * Amplify names its tables `<Model>-<appsyncApiId>-NONE`; the new stack names them
 * `cosplayresources-<env>-<Model>`. This script scans each source table and writes the items to the matching
 * target table. It never modifies or deletes anything in the source tables.
 *
 * DRY RUN IS THE DEFAULT. Nothing is written unless --execute is passed.
 *
 *   node scripts/migrate-data.mjs --source-api-id abc123 --target-env prod            # dry run: counts + samples
 *   node scripts/migrate-data.mjs --source-api-id abc123 --target-env prod --execute  # copies
 *
 * Options:
 *   --source-api-id <id>   AppSync API id that is part of the Amplify table names (required)
 *   --target-env <env>     CDK environment name, e.g. dev or prod (required)
 *   --region <region>      default eu-central-1
 *   --models A,B           only these models (default: all 17)
 *   --sub-map <file.json>  {"<old sub>": "<new sub>"}; only needed when users were moved to a NEW user pool.
 *                          Rewrites owner, Profile/ModuleSettings.userId and AuditLog.actorId.
 *   --execute              actually write
 *
 * What is transformed:
 *   - `__typename` is dropped (nothing reads it any more).
 *   - `owner` values in Amplify's legacy `sub::username` form are normalised to `sub`.
 *   - with --sub-map, ids are remapped as described above; ids missing from the map are reported and kept.
 * - `UserSettings` is NOT migrated: main replaced it with `ModuleSettings` (one row per user and module, JSON `values`),
 *   and the rewrite has no UserSettings table. Old preference rows are not converted (open decision, see
 *   docs/migration/parity-checklist.md); `ModuleSettings` and `Draft` (composite keys) are copied as they are.
 * Everything else, including createdAt/updatedAt and ids, is copied unchanged, so re-running is idempotent
 * (same keys are overwritten with the same content). Rows written to the new tables by the new API after the
 * first run WILL be overwritten if the same key still exists in the source.
 */
import {readFileSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {BatchWriteItemCommand, DescribeTableCommand, DynamoDBClient, ScanCommand} from '@aws-sdk/client-dynamodb'

/** Model -> key attributes (partition key first, then the sort key of the two composite-key models). */
const MODELS = {
    Profile: ['userId'], ModuleSettings: ['userId', 'moduleKey'], StoreTag: ['id'], StoreTagCategory: ['id'],
    TipTagCategory: ['id'], TipTag: ['id'], Store: ['id'], Tip: ['id'], NewsItem: ['id'],
    Draft: ['entityType', 'entityId'], Comment: ['id'], Vote: ['id'], TipFavourite: ['id'], StoreFavourite: ['id'],
    MaterialMapping: ['id'], AuditLog: ['id'], FeaturedCosplay: ['id'],
}

const {values: args} = parseArgs({
    options: {
        'source-api-id': {type: 'string'},
        'target-env': {type: 'string'},
        region: {type: 'string', default: 'eu-central-1'},
        models: {type: 'string'},
        'sub-map': {type: 'string'},
        execute: {type: 'boolean', default: false},
    },
})

if (!args['source-api-id'] || !args['target-env']) {
    console.error('Usage: node scripts/migrate-data.mjs --source-api-id <id> --target-env <env> [--execute]')
    process.exit(2)
}

const selected = args.models ? args.models.split(',').map(s => s.trim()) : Object.keys(MODELS)
const unknown = selected.filter(m => !(m in MODELS))
if (unknown.length) {
    console.error(`Unknown model(s): ${unknown.join(', ')}`)
    process.exit(2)
}

const subMap = args['sub-map'] ? JSON.parse(readFileSync(args['sub-map'], 'utf-8')) : null
const dryRun = !args.execute
const dynamo = new DynamoDBClient({region: args.region})

const sourceTable = model => `${model}-${args['source-api-id']}-NONE`
const targetTable = model => `cosplayresources-${args['target-env']}-${model}`

const unmapped = new Set()

function remapSub(value) {
    if (!subMap || typeof value !== 'string') return value
    if (value in subMap) return subMap[value]
    unmapped.add(value)
    return value
}

/** Applies the documented transformations to one item in DynamoDB JSON. Exported shape: {item, changed}. */
function transform(model, item) {
    const out = {...item}
    let changed = false

    if ('__typename' in out) {
        delete out.__typename
        changed = true
    }
    if (out.owner?.S !== undefined) {
        const sub = out.owner.S.split('::')[0]
        const mapped = remapSub(sub)
        if (mapped !== out.owner.S) {
            out.owner = {S: mapped}
            changed = true
        }
    }
    if (subMap) {
        const idField = model === 'AuditLog' ? 'actorId' : MODELS[model][0] === 'userId' ? 'userId' : null
        if (idField && out[idField]?.S !== undefined) {
            const mapped = remapSub(out[idField].S)
            if (mapped !== out[idField].S) {
                out[idField] = {S: mapped}
                changed = true
            }
        }
    }
    return {item: out, changed}
}

async function tableExists(name) {
    try {
        await dynamo.send(new DescribeTableCommand({TableName: name}))
        return true
    } catch (err) {
        if (err.name === 'ResourceNotFoundException') return false
        throw err
    }
}

async function writeBatch(table, items) {
    let pending = items.map(Item => ({PutRequest: {Item}}))
    for (let attempt = 0; pending.length; attempt++) {
        if (attempt > 8) throw new Error(`Gave up writing ${pending.length} items to ${table}`)
        if (attempt) await new Promise(resolve => setTimeout(resolve, 2 ** attempt * 100))
        const res = await dynamo.send(new BatchWriteItemCommand({RequestItems: {[table]: pending}}))
        pending = res.UnprocessedItems?.[table] ?? []
    }
}

async function migrate(model) {
    const source = sourceTable(model)
    const target = targetTable(model)
    const keys = MODELS[model]

    if (!await tableExists(source)) {
        console.log(`${model.padEnd(18)} SKIPPED  source table ${source} not found`)
        return {model, read: 0, written: 0, skipped: true}
    }
    if (!dryRun && !await tableExists(target)) {
        throw new Error(`Target table ${target} does not exist. Deploy the CDK stack first.`)
    }

    let read = 0, written = 0, changed = 0, invalid = 0
    let sample = null
    let ExclusiveStartKey

    do {
        const page = await dynamo.send(new ScanCommand({TableName: source, ExclusiveStartKey}))
        const batch = []
        for (const raw of page.Items ?? []) {
            read++
            if (keys.some(key => raw[key]?.S === undefined)) {
                invalid++
                continue
            }
            const result = transform(model, raw)
            if (result.changed) {
                changed++
                sample ??= {before: raw, after: result.item}
            }
            batch.push(result.item)
        }
        if (!dryRun) {
            for (let i = 0; i < batch.length; i += 25) {
                await writeBatch(target, batch.slice(i, i + 25))
                written += Math.min(25, batch.length - i)
            }
        }
        ExclusiveStartKey = page.LastEvaluatedKey
    } while (ExclusiveStartKey)

    const verb = dryRun ? 'would copy' : 'copied'
    console.log(`${model.padEnd(18)} ${verb} ${String(dryRun ? read - invalid : written).padStart(6)} items`
        + `  (${changed} transformed${invalid ? `, ${invalid} without key SKIPPED` : ''})  ${source} -> ${target}`)
    if (dryRun && sample) {
        console.log('  example before:', JSON.stringify(sample.before))
        console.log('  example after: ', JSON.stringify(sample.after))
    }
    return {model, read, written, invalid}
}

console.log(dryRun
    ? '--- DRY RUN: reading only, nothing will be written. Pass --execute to copy. ---'
    : '--- EXECUTE: writing to the target tables. ---')

const results = []
for (const model of selected) results.push(await migrate(model))

if (unmapped.size) {
    console.log(`\nWARNING: ${unmapped.size} user id(s) are not in the sub map and were kept as-is:`)
    for (const sub of [...unmapped].slice(0, 20)) console.log(`  ${sub}`)
    if (unmapped.size > 20) console.log(`  ... and ${unmapped.size - 20} more`)
}

const total = results.reduce((sum, r) => sum + r.read, 0)
console.log(`\n${dryRun ? 'Dry run finished' : 'Migration finished'}: ${total} items read from`
    + ` ${results.filter(r => !r.skipped).length} table(s).`)
if (results.some(r => r.invalid)) process.exitCode = 1
