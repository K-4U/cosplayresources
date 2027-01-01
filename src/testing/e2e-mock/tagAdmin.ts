type Row = Record<string, any>
type TagArguments = {model: string; tagId: string; targetId?: string}

/**
 * `tagUsage`, `mergeTags` and `deleteTag` on the mock's rows. Kept simple: no audit rows and no suggested edits, those are
 * tested with the Lambda (`amplify/modules/generic/tag-admin`).
 */
export function createTagAdminMock(rowsOf: (model: string) => Row[], isAdmin: () => boolean, changed: (model: string) => void) {
  const unauthorized = {data: null, errors: [{message: 'Unauthorized: Admin only'}]}
  const itemModel = (model: string) => model === 'TipTag' ? 'Tip' : 'Store'
  const payloadOf = (draft: Row): Row => JSON.parse(draft.payload ?? '{}')
  const draftsWith = ({model, tagId}: TagArguments) =>
    rowsOf('Draft').filter((draft) => draft.entityType === itemModel(model) && payloadOf(draft).tagIds?.includes(tagId))
  const itemsWith = ({model, tagId}: TagArguments) => rowsOf(itemModel(model)).filter((item) => item.tagIds?.includes(tagId))
  const mappingsWith = ({model, tagId}: TagArguments) => model === 'StoreTag' ? rowsOf('MaterialMapping').filter((row) => row.tagId === tagId) : []

  const usage = (args: TagArguments) => ({
    items: new Set([...itemsWith(args).filter((item) => !item.deletedAt).map((item) => item.id), ...draftsWith(args).map((draft) => draft.entityId)]).size,
    materials: mappingsWith(args).length,
  })

  function retire(args: TagArguments) {
    const used = usage(args)
    const replace = (ids: string[]) => [...new Set(ids.flatMap((id) => id !== args.tagId ? [id] : args.targetId ? [args.targetId] : []))]
    for (const item of itemsWith(args)) item.tagIds = replace(item.tagIds)
    for (const draft of draftsWith(args)) draft.payload = JSON.stringify({...payloadOf(draft), tagIds: replace(payloadOf(draft).tagIds)})
    for (const mapping of mappingsWith(args)) mapping.tagId = args.targetId ?? null
    const tag = rowsOf(args.model).find((row) => row.id === args.tagId)
    if (tag) tag.deletedAt = new Date().toISOString()
    for (const model of [itemModel(args.model), 'Draft', 'MaterialMapping', args.model]) changed(model)
    return used
  }

  const guarded = (run: (args: TagArguments) => Row) => async (args: TagArguments) => isAdmin() ? {data: run(args)} : unauthorized
  return {
    queries: {tagUsage: guarded(usage)},
    mutations: {mergeTags: guarded(retire), deleteTag: guarded(({model, tagId}) => retire({model, tagId}))},
  }
}
