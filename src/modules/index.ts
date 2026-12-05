import {TipModule} from './tips'
import {StoreModule} from './stores'
import {CommentModule} from './comments'
import {NewsModule} from './news'
import {UsersModule} from './users'
import {FeaturedModule} from './featured'
import {NotificationsModule} from './notifications'
import {FeedbackModule} from './feedback'

export type {AppModule, Action, AppGroup, ScopedAction} from './types'

export const MODULES = [
  TipModule,
  StoreModule,
  CommentModule,
  NewsModule,
  UsersModule,
  FeaturedModule,
  NotificationsModule,
  FeedbackModule,
] as const

export type Subject = (typeof MODULES)[number]['key'] | 'all'
