import {DynamoDBClient} from '@aws-sdk/client-dynamodb'
import {DynamoDBDocumentClient, ScanCommand} from '@aws-sdk/lib-dynamodb'
import {getBaseUserPermissionStrings} from '../../../src/modules'

const dynamoDbClient = DynamoDBDocumentClient.from(new DynamoDBClient({}))

type PreTokenGenerationV2Event = {
  request: {
    userAttributes?: Record<string, string>
    groupConfiguration?: {
      groupsToOverride?: string[]
    }
  }
  response: {
    claimsAndScopeOverrideDetails?: {
      accessTokenGeneration?: {
        claimsToAddOrOverride?: Record<string, string>
      }
    }
  }
}

type RolePermissionItem = {
  group?: string
  action?: string
  subject?: string
  enabled?: boolean
}

function getRolePermissionTableName(): string {
  const tableName = process.env.ROLE_PERMISSION_TABLE_NAME

  if (!tableName) {
    throw new Error('ROLE_PERMISSION_TABLE_NAME is not defined')
  }

  return tableName
}

export const handler = async (event: PreTokenGenerationV2Event) => {
  const groups = event.request.groupConfiguration?.groupsToOverride ?? []
  const permissions = new Set<string>(getBaseUserPermissionStrings())

  if (groups.length > 0) {
    let exclusiveStartKey: Record<string, unknown> | undefined

    do {
      const scanResult = await dynamoDbClient.send(new ScanCommand({
        TableName: getRolePermissionTableName(),
        FilterExpression: '#group IN (' + groups.map((_, index) => `:group${index}`).join(', ') + ') AND #enabled = :enabled',
        ExpressionAttributeNames: {
          '#group': 'group',
          '#enabled': 'enabled',
        },
        ExpressionAttributeValues: Object.fromEntries([
          ...groups.map((group, index) => [`:group${index}`, group]),
          [':enabled', true],
        ]),
        ExclusiveStartKey: exclusiveStartKey,
      }))

      for (const item of (scanResult.Items as RolePermissionItem[] | undefined) ?? []) {
        if (item.action && item.subject) {
          permissions.add(`${item.action}:${item.subject}`)
        }
      }

      exclusiveStartKey = scanResult.LastEvaluatedKey as Record<string, unknown> | undefined
    } while (exclusiveStartKey)
  }

  event.response.claimsAndScopeOverrideDetails ??= {}
  event.response.claimsAndScopeOverrideDetails.accessTokenGeneration ??= {}
  event.response.claimsAndScopeOverrideDetails.accessTokenGeneration.claimsToAddOrOverride ??= {}
  event.response.claimsAndScopeOverrideDetails.accessTokenGeneration.claimsToAddOrOverride['custom:permissions'] = JSON.stringify(Array.from(permissions))

  return event
}
