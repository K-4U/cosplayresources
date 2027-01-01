export interface TipTagRow {
  id: string
  name: string
  categoryId?: string | null
}

export interface TipTagCategoryRow {
  id: string
  name: string
  color?: string | null
  sortOrder?: number | null
}

/** Every tag with one name, in the order of their categories: "Foam" of Armor and "Foam" of Props. */
export interface TipTagName {
  /** The name in lower case: names are compared without looking at capitals. */
  key: string
  name: string
  tags: { id: string; category?: TipTagCategoryRow }[]
}

export type TipTagLookup = Map<string, TipTagName>

export interface TipTagLabel {
  key: string
  label: string
  color?: string
}

const orderOf = (category?: TipTagCategoryRow) => category?.sortOrder ?? Number.MAX_SAFE_INTEGER

export function sortTipTagCategories<T extends TipTagCategoryRow>(categories: readonly T[]): T[] {
  return [...categories].sort((a, b) => orderOf(a) - orderOf(b) || a.name.localeCompare(b.name))
}

export function groupTipTags(tags: readonly TipTagRow[], categories: readonly TipTagCategoryRow[]): TipTagName[] {
  const categoryById = new Map(categories.map(category => [category.id, category]))
  const groups = new Map<string, TipTagName>()
  for (const tag of tags) {
    const key = tag.name.trim().toLowerCase()
    const group = groups.get(key) ?? {key, name: tag.name, tags: []}
    group.tags.push({id: tag.id, category: categoryById.get(tag.categoryId ?? '')})
    groups.set(key, group)
  }
  for (const group of groups.values()) group.tags.sort((a, b) => orderOf(a.category) - orderOf(b.category))
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** Tag id -> the name it belongs to. */
export function createTipTagLookup(tags: readonly TipTagRow[], categories: readonly TipTagCategoryRow[]): TipTagLookup {
  return new Map(groupTipTags(tags, categories).flatMap(group => group.tags.map(tag => [tag.id, group] as const)))
}

/** "Armor: Foam"; a tag without a category is only its name. */
export function tipTagLabel(tagId: string, lookup: TipTagLookup): TipTagLabel | undefined {
  const group = lookup.get(tagId)
  const category = group?.tags.find(tag => tag.id === tagId)?.category
  if (!group) return undefined
  return {key: tagId, label: category ? `${category.name}: ${group.name}` : group.name, color: category?.color ?? undefined}
}

/**
 * What a tip shows for its tags, in the tip's own order. With a name's tag from EVERY category that has it, the tip is about
 * that subject in general: one label with only the name.
 */
export function tipTagLabels(tagIds: readonly (string | null)[] | null | undefined, lookup?: TipTagLookup): TipTagLabel[] {
  if (!lookup) return []
  const ids = new Set((tagIds ?? []).filter((id): id is string => !!id))
  const labels = new Map<string, TipTagLabel>()
  for (const id of ids) {
    const group = lookup.get(id)
    if (!group) continue
    if (group.tags.length > 1 && group.tags.every(tag => ids.has(tag.id))) labels.set(`name:${group.key}`, {key: `name:${group.key}`, label: group.name})
    else labels.set(id, tipTagLabel(id, lookup)!)
  }
  return [...labels.values()]
}
