export interface TagRuleTag {
  id: string
  name: string
  categoryId?: string | null
}

export interface TagRuleCategory {
  id: string
  name: string
}

/** What is wrong with a tag's name: another tag is already called that, or the category itself is called that. */
export type TagNameProblem = { kind: 'duplicate'; tag: TagRuleTag } | { kind: 'category' }

export const sameTagName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * The two name rules for every store and tip tag. `id`: the tag being renamed or moved, which never clashes with itself.
 * `uniqueNames` (store tags): the name exists once over all categories, not once per category.
 */
export function tagNameProblem(
    tag: { id?: string | null; name: string; categoryId: string | null },
    tags: readonly TagRuleTag[],
    categories: readonly TagRuleCategory[],
    {uniqueNames = false}: { uniqueNames?: boolean } = {},
): TagNameProblem | null {
  const category = categories.find(({id}) => id === tag.categoryId)
  if (category && sameTagName(category.name, tag.name)) return {kind: 'category'}
  const duplicate = tags.find(other => other.id !== tag.id && (uniqueNames || (other.categoryId ?? null) === tag.categoryId) && sameTagName(other.name, tag.name))
  return duplicate ? {kind: 'duplicate', tag: duplicate} : null
}

/** The other side of the second rule: a category cannot take the name of a tag inside it. */
export function categoryNameTaken(category: { id?: string | null; name: string }, tags: readonly TagRuleTag[]): boolean {
  return !!category.id && tags.some(tag => tag.categoryId === category.id && sameTagName(tag.name, category.name))
}
