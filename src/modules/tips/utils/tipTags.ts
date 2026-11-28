export type TipTagLookup = Map<string, {name: string; color?: string | null}>

/** The tip's tags that exist in `lookup`, in the tip's own order. */
export function tipTagEntries(tip: {tagIds?: (string | null)[] | null}, lookup?: TipTagLookup) {
  return (tip.tagIds ?? [])
    .filter((tagId): tagId is string => Boolean(tagId))
    .map(tagId => ({id: tagId, meta: lookup?.get(tagId)}))
    .filter(entry => Boolean(entry.meta))
}
