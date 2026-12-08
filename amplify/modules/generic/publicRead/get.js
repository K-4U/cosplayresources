import {util} from '@aws-appsync/utils'
import * as ddb from '@aws-appsync/utils/dynamodb'

// AppSync uploads this file as is: it cannot import a shared one, so the visibility rule lives here and in list.js.
export function request(ctx) {
  return ddb.get({key: {id: ctx.args.id}})
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type)
  const item = ctx.result
  if (!item) return null
  const identity = ctx.identity
  const groups = identity && identity.groups ? identity.groups : []
  const staff = groups.some(group => group === 'Moderator' || group === 'Admin')
  const own = identity && identity.sub && item.owner === identity.sub
  return staff || own || (item.published === true && !item.deletedAt) ? item : null
}
