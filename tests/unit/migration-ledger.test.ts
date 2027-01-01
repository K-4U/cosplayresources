import {readdirSync, readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {App, Stack} from 'aws-cdk-lib'
import {Match, Template} from 'aws-cdk-lib/assertions'
import {Table} from 'aws-cdk-lib/aws-dynamodb'
import {describe, expect, it} from 'vitest'
import {MigrationLedger} from '../../amplify/modules/generic/migrations/ledger'
import {migrationParameter} from '../../amplify/modules/generic/migrations/parameter'

const ROOT = resolve(import.meta.dirname, '../..')

function synthesize(context: Record<string, string>) {
  const stack = new Stack(new App({context}), 'Test')
  new MigrationLedger(stack, 'MigrationLedger', {Tip: Table.fromTableName(stack, 'Tip', 'Tip-abc-NONE')})
  return Template.fromStack(stack)
}

describe('MigrationLedger', () => {
  const template = synthesize({'amplify-backend-namespace': 'app123', 'amplify-backend-name': 'feature/new tags'})

  it('creates a ledger table no deploy can delete, with the keys ddb-migration-tools expects', () => {
    template.hasResource('AWS::DynamoDB::Table', {
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
      Properties: {
        KeySchema: [{AttributeName: 'pk', KeyType: 'HASH'}, {AttributeName: 'sk', KeyType: 'RANGE'}],
        DeletionProtectionEnabled: true,
        PointInTimeRecoverySpecification: {PointInTimeRecoveryEnabled: true},
      },
    })
  })

  it('publishes the table names, under a valid parameter name for any branch', () => {
    template.hasResourceProperties('AWS::SSM::Parameter', {
      Name: '/cosplayresources/migrations/app123/feature/new_20_tags',
      Value: {'Fn::Join': ['', Match.arrayWith([Match.stringLikeRegexp('"Tip":"Tip-abc-NONE"')])]},
    })
  })

  it('gives every branch its own parameter name', () => {
    const names = ['main', 'feature/x', 'feature-x', 'feature_x', 'feature#x', 'feature x'].map((branch) => migrationParameter('app123', branch))
    expect(new Set(names).size).toBe(names.length)
    expect(names[0]).toBe('/cosplayresources/migrations/app123/main')
    expect(names.filter((name) => !/^[A-Za-z0-9_./-]+$/.test(name))).toEqual([])
  })

  it('refuses a synth without the ampx context', () => {
    expect(() => synthesize({})).toThrow('amplify-backend-namespace')
  })
})

describe('the migrations in this repo', () => {
  it('have names that sort by time (ddb-migrate runs them in name order and skips files it does not know)', () => {
    const files = readdirSync(resolve(ROOT, 'amplify/modules/generic/migrations/versions')).filter((file) => !file.startsWith('.'))
    expect(files.filter((file) => !/^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}_[a-z0-9-]+\.ts$/.test(file))).toEqual([])
  })

  it('run in the pipeline after the backend deploy', () => {
    const pipeline = readFileSync(resolve(ROOT, 'amplify.yml'), 'utf8')
    expect(pipeline.indexOf('ddb-migrate')).toBeGreaterThan(pipeline.indexOf('ampx pipeline-deploy'))
    expect(pipeline.indexOf('ddb-migrate')).toBeLessThan(pipeline.indexOf('\nfrontend:'))
  })
})
