import {util} from '@aws-appsync/utils'
import * as ddb from '@aws-appsync/utils/dynamodb'

// AppSync uploads this file as is: it cannot import a shared one, so the visibility rule lives here, in get.js and in list.js.
export function request(ctx) {
  return ddb.query({index: 'bySlug', query: {slug: {eq: ctx.args.slug}}, limit: 1})
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type)
  const item = ctx.result.items[0]
  if (!item) return null
  if (ctx.args.claim) return {id: item.id}
  const identity = ctx.identity
  const groups = identity && identity.groups ? identity.groups : []
  const staff = groups.some(group => group === 'Moderator' || group === 'Admin')
  const own = identity && identity.sub && item.owner === identity.sub
  return staff || own || (item.published === true && !item.deletedAt) ? item : null
}
