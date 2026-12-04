import {useData} from '../composables/useData'
import {captureHandledError} from '@/plugins/sentry'

export async function seedCategories() {
  const client = useData()
    const DEFAULT_TAGS = [
        {name: 'Wigs', slug: 'wigs', color: '#8b5cf6'},
        {name: 'Lenses', slug: 'lenses', color: '#06b6d4'},
        {name: 'Foam', slug: 'foam', color: '#f59e0b'},
        {name: 'Filament', slug: 'filament', color: '#10b981'}
    ]

  try {
      const {data: existingTags} = await client.models.StoreTag.list()

      if (existingTags.length === 0) {
          console.log('No tags found. Seeding defaults...')

          for (const tag of DEFAULT_TAGS) {
              await client.models.StoreTag.create(tag, {authMode: 'userPool'})
              console.log(`Created tag: ${tag.name}`)
      }

      return true
    }
  } catch (error) {
      captureHandledError(error, {context: 'seed.seedTags'})
      console.error('Error seeding tags:', error)
  }

    return false
}
