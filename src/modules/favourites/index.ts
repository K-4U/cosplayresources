import type {AppModule} from '../types'

export const FavouriteModule = {
  key: 'Favourite',
  slug: 'favourites',
    groupActions: {},
  enabled: () => true,
} satisfies AppModule
