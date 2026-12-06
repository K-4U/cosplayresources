import {TipModule} from './tips'
import {StoreModule} from './stores'
import {CommentModule} from './comments'
import {NewsModule} from './news'
import {UsersModule} from './users'
import {FeaturedModule} from './featured'
import {NotificationsModule} from './notifications'
import {FeedbackModule} from './feedback'
import {MetricsModule} from './metrics'
import {enabledModules} from './registry'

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
  MetricsModule,
] as const

export type Subject = (typeof MODULES)[number]['key'] | 'all'

/** Known modules stay available for identity and route ownership even when disabled. */
export function getEnabledModules(): readonly AppModule[] {
  return enabledModules(MODULES)
}

export function isModuleEnabled(key: string): boolean {
  return getEnabledModules().some(module => module.key === key)
}

export function searchPresentation(type: unknown) {
  return getEnabledModules().find(module => module.search?.type === type)?.search ?? null
}

import type {AppModule} from './types'
