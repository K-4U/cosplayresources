import {util} from '@aws-appsync/utils'
import * as ddb from '@aws-appsync/utils/dynamodb'

// AppSync uploads this file as is: it cannot import a shared one, so the visibility rule lives here and in get.js.
export function request(ctx) {
  const identity = ctx.identity
  const groups = identity && identity.groups ? identity.groups : []
  const conditions = []
  if (!groups.some(group => group === 'Moderator' || group === 'Admin')) {
    const published = {published: {eq: true}, deletedAt: {attributeExists: false}}
    conditions.push(identity && identity.sub ? {or: [published, {owner: {eq: identity.sub}}]} : published)
  }
  if (ctx.args.filter) conditions.push(ctx.args.filter)
  const scan = {limit: ctx.args.limit, nextToken: ctx.args.nextToken}
  if (conditions.length) scan.filter = {and: conditions}
  return ddb.scan(scan)
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type)
  return {items: ctx.result.items, nextToken: ctx.result.nextToken}
}
