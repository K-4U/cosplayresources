import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../amplify/data/resource'

const client = generateClient<Schema>()

const DEFAULT_CATEGORIES = ['Wigs', 'Lenses', 'Foam', 'Filament']

export async function seedCategories() {
  try {
    const { data: existingCategories } = await client.models.Category.list()
    
    if (existingCategories.length === 0) {
      console.log('No categories found. Seeding defaults...')
      
      for (const name of DEFAULT_CATEGORIES) {
        await client.models.Category.create({ name }, { authMode: 'userPool' })
        console.log(`Created category: ${name}`)
      }
      
      return true
    }
  } catch (error) {
    console.error('Error seeding categories:', error)
  }
  return false
}
