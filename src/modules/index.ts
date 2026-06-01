import {TipModule} from './tips'
import {StoreModule} from './stores'
import {CommentModule} from './comments'
import {NewsModule} from './news'
import {TagModule} from './tags'
import {MaterialModule} from './materials'
import {UserModule} from './users'
import {ProfileModule} from './profile'
import {AuditLogModule} from './audit-log'
import {UserSettingsModule} from './user-settings'
import {RolePermissionModule} from './role-permission'
import {FavouriteModule} from './favourites'
import {VoteModule} from './votes'
import type {BasePermissions} from './types'

export type {AppModule, Action, ModuleCategory, BasePermissions} from './types'

export const MODULES = [
  TipModule,
  StoreModule,
  CommentModule,
  NewsModule,
  TagModule,
  MaterialModule,
  UserModule,
  ProfileModule,
  AuditLogModule,
  UserSettingsModule,
  RolePermissionModule,
  FavouriteModule,
  VoteModule,
] as const

export type Subject = (typeof MODULES)[number]['key'] | 'all'

export const ADMIN_SUBJECTS: Subject[] = [...MODULES]
  .filter(m => m.adminAccess)
  .map(m => m.key as Subject)

export const PUBLIC_READ_SUBJECTS: Subject[] = [...MODULES]
  .filter(m => m.publicRead)
  .map(m => m.key as Subject)

export function getBaseUserPermissionStrings(): string[] {
  return [...MODULES].flatMap(m => {
    const bp = (m as {basePermissions?: BasePermissions}).basePermissions
    if (!bp) return []
    const perms: string[] = []
    if (bp.read) perms.push(`read:${m.key}`)
    if (bp.create) perms.push(`create:${m.key}`)
    if (bp.update) perms.push(`update:${m.key}:own`)
    if (bp.delete) perms.push(`delete:${m.key}:own`)
    return perms
  })
}
