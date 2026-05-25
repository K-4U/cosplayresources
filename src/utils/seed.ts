import {useData} from '../composables/useData'

export async function seedCategories() {
  const client = useData()
  const DEFAULT_CATEGORIES = ['Wigs', 'Lenses', 'Foam', 'Filament']
  try {
    const {data: existingCategories} = await client.models.StoreCategory.list()

    if (existingCategories.length === 0) {
      console.log('No categories found. Seeding defaults...')

      for (const name of DEFAULT_CATEGORIES) {
        await client.models.StoreCategory.create({name}, {authMode: 'userPool'})
        console.log(`Created category: ${name}`)
      }

      return true
    }
  } catch (error) {
    console.error('Error seeding categories:', error)
  }
  return false
}
