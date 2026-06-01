import type {AppModule} from '../types'

export const FavouriteModule = {
  key: 'Favourite',
  slug: 'favourites',
  category: 'community',
  publicRead: false,
  adminAccess: false,
  basePermissions: {create: true, delete: true},
  enabled: () => true,
  getActions: () => [] as const,
} satisfies AppModule
