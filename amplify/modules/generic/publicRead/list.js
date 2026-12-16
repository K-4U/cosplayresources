import {util} from '@aws-appsync/utils'
import * as ddb from '@aws-appsync/utils/dynamodb'

const MAX_LIMIT = 200

// News is Admin-only for staff (decided 2026-12-14): a Moderator reads it like any member. The query name says the model.
const isNews = ctx => ctx.info.fieldName.indexOf('NewsItem') !== -1

// AppSync uploads this file as is: it cannot import a shared one, so the visibility rule lives here, in get.js and in bySlug.js.
// A deleted row is in no answer (staff manage them through the model itself, the admin pages); everyone else sees published
// rows plus their own.
export function request(ctx) {
  const identity = ctx.identity
  const groups = identity && identity.groups ? identity.groups : []
  const conditions = [{deletedAt: {attributeExists: false}}]
  if (!groups.some(group => group === 'Admin' || (group === 'Moderator' && !isNews(ctx)))) {
    const published = {published: {eq: true}}
    conditions.push(identity && identity.sub ? {or: [published, {owner: {eq: identity.sub}}]} : published)
  }
  if (ctx.args.filter) conditions.push(ctx.args.filter)
  // A caller may ask for a page size, never for more than MAX_LIMIT rows; without one DynamoDB's own 1 MB page applies.
  const scan = {limit: ctx.args.limit ? Math.min(ctx.args.limit, MAX_LIMIT) : undefined, nextToken: ctx.args.nextToken}
  scan.filter = {and: conditions}
  return ddb.scan(scan)
}

// `lastModifiedBy` (whoever last wrote the row, often staff) is for nobody: only Lambdas read it, in the table. A store's `screenshotRemovedReason` is only for staff and the row's owner.
function visible(item, identity, staff) {
  const privileged = staff || (identity && identity.sub && item.owner === identity.sub)
  const out = {}
  Object.keys(item).forEach(key => {
    if (key !== 'lastModifiedBy' && (privileged || key !== 'screenshotRemovedReason')) out[key] = item[key]
  })
  return out
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type)
  const identity = ctx.identity
  const groups = identity && identity.groups ? identity.groups : []
  const staff = groups.some(group => group === 'Admin' || (group === 'Moderator' && !isNews(ctx)))
  return {items: ctx.result.items.map(item => visible(item, identity, staff)), nextToken: ctx.result.nextToken}
}
