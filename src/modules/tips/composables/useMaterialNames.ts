import {ref} from 'vue'
import {useData} from '@/composables/useData'

/**
 * Loads the canonical, de-duplicated (case-insensitive) set of every material
 * name ever seen, sourced from all Tips' `requiredMaterials` plus any
 * placeholder `MaterialMapping` rows (materialName registered with no tagId).
 * Used both by the admin materials mapping page and by MaterialsInput.vue so
 * that material names are entered/normalized consistently everywhere.
 */
export function useMaterialNames() {
  const client = useData()
  const names = ref<string[]>([])
  /** How many tips use each material, by canonical name; the most used materials show first. */
  const usage = ref<Record<string, number>>({})
  const loading = ref(false)

  // lowercase -> canonical (first-seen) casing
  const canonicalByLower = new Map<string, string>()
  const tipCountByLower = new Map<string, number>()

  function register(raw: string | null | undefined) {
    const trimmed = raw?.trim()
    if (!trimmed) return
    const lower = trimmed.toLowerCase()
    if (!canonicalByLower.has(lower)) {
      canonicalByLower.set(lower, trimmed)
    }
  }

  /** Resolve a possibly-differently-cased name to the existing canonical casing, if any. */
  function resolveCanonical(raw: string): string {
    const trimmed = raw.trim()
    if (!trimmed) return trimmed
    return canonicalByLower.get(trimmed.toLowerCase()) ?? trimmed
  }

  function refreshNames() {
    names.value = [...canonicalByLower.values()].sort((a, b) => a.localeCompare(b))
    usage.value = Object.fromEntries([...canonicalByLower].map(([lower, name]) => [name, tipCountByLower.get(lower) ?? 0]))
  }

  async function load() {
    loading.value = true
    try {
      canonicalByLower.clear()
      tipCountByLower.clear()

      let tipToken: string | undefined = undefined
      do {
        const tipResult: any = await client.models.Tip.list({limit: 100, nextToken: tipToken} as any)
        for (const tip of tipResult.data ?? []) {
          for (const m of (tip as any).requiredMaterials ?? []) {
            register(m)
            const lower = String(m ?? '').trim().toLowerCase()
            if (lower) tipCountByLower.set(lower, (tipCountByLower.get(lower) ?? 0) + 1)
          }
        }
        tipToken = tipResult.nextToken ?? undefined
      } while (tipToken)

      let mappingToken: string | undefined = undefined
      do {
        const mappingResult: any = await client.models.MaterialMapping.list({limit: 100, nextToken: mappingToken} as any)
        for (const mapping of mappingResult.data ?? []) {
          register(mapping.materialName)
        }
        mappingToken = mappingResult.nextToken ?? undefined
      } while (mappingToken)

      refreshNames()
    } finally {
      loading.value = false
    }
  }

  return {names, usage, loading, load, resolveCanonical, register: (raw: string) => {
    register(raw)
    refreshNames()
  }}
}
