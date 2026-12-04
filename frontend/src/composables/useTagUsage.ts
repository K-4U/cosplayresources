import {onMounted, ref} from 'vue'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'

/**
 * How many stores or tips use each tag, counted in the browser from every record's `tagIds`. Fine for a catalogue
 * of some hundreds; if it grows far beyond that, count on the backend instead. Stays empty on failure, which just
 * means the tags are not ranked.
 */
export function useTagUsage(model: 'Store' | 'Tip') {
  const client = useData()
  const usage = ref<Record<string, number>>({})

  onMounted(async () => {
    try {
      const counts: Record<string, number> = {}
      let nextToken: string | null | undefined
      do {
        const result: { data: { tagIds?: (string | null)[] | null }[]; nextToken?: string | null } =
            await (client.models as any)[model].list({selectionSet: ['tagIds'], limit: 1000, nextToken})
        for (const record of result.data) {
          for (const id of record.tagIds ?? []) if (id) counts[id] = (counts[id] ?? 0) + 1
        }
        nextToken = result.nextToken
      } while (nextToken)
      usage.value = counts
    } catch (err) {
      captureHandledError(err, {context: `useTagUsage.${model}`})
      console.error(err)
    }
  })

  return {usage}
}
