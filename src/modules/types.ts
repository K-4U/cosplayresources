export type Action = 'create' | 'read' | 'update' | 'delete' | 'admin'
export type ModuleCategory = 'content' | 'community' | 'taxonomy' | 'users' | 'system'

export interface BasePermissions {
  /** can('read', subject) — no condition */
  read?: true
  /** can('create', subject) — no condition (creator becomes owner) */
  create?: true
  /** can('update', subject, { owner: userId }) — own condition */
  update?: true
  /** can('delete', subject, { owner: userId }) — own condition */
  delete?: true
}

export interface AppModule {
  /** CASL subject name (matches Amplify model name) */
  readonly key: string
  /** Folder name in src/modules/ and URL segment for auto-routing */
  readonly slug: string
  readonly category: ModuleCategory
  /** Whether unauthenticated users may read this module's content */
  readonly publicRead: boolean
  /** Whether this module has admin management access */
  readonly adminAccess: boolean
  /** Default CASL permissions for any authenticated user (fallback when no JWT perms exist) */
  readonly basePermissions?: BasePermissions
  /** Whether this module is active in this environment */
  enabled(): boolean
  /** CASL actions configurable for this module (empty = no admin UI) */
  getActions(): readonly Action[]
}
