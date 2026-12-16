import {util} from '@aws-appsync/utils'
import * as ddb from '@aws-appsync/utils/dynamodb'

// News is Admin-only for staff (decided 2026-12-14): a Moderator reads it like any member. The query name says the model.
const isNews = ctx => ctx.info.fieldName.indexOf('NewsItem') !== -1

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
  const staff = groups.some(group => group === 'Admin' || (group === 'Moderator' && !isNews(ctx)))
  const own = !!(identity && identity.sub && item.owner === identity.sub)
  if (item.deletedAt) return null
  if (staff) return item
  if (own) return item
  if (item.published !== true) return null
  // `lastModifiedBy` is the id of whoever last wrote the row (often staff): only staff and the row's owner get it (so does a store's `screenshotRemovedReason`).
  const out = {}
  Object.keys(item).forEach(key => {
    if (key !== 'lastModifiedBy' && key !== 'screenshotRemovedReason') out[key] = item[key]
  })
  return out
}
