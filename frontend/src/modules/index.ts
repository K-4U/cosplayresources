import {TipModule} from './tips'
import {StoreModule} from './stores'
import {CommentModule} from './comments'
import {NewsModule} from './news'
import {UsersModule} from './users'

export type {AppModule, Action, AppGroup, ScopedAction} from './types'

export const MODULES = [
  TipModule,
  StoreModule,
  CommentModule,
  NewsModule,
  UsersModule,
] as const

export type Subject = (typeof MODULES)[number]['key'] | 'all'
