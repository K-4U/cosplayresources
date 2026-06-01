import type {Component} from 'vue'

export type Action = 'create' | 'read' | 'update' | 'delete' | 'admin'
export type ModuleCategory = 'content' | 'community' | 'taxonomy' | 'users' | 'system'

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
  /** Whether this module is active in this environment */
  enabled(): boolean
  /** CASL actions configurable for this module (empty = no admin UI) */
  getActions(): readonly Action[]

  /** Component rendered inside the logged-in dashboard <v-row>. Must include its own <v-col> wrapper. Null = not shown. */
  frontPageComponent?: Component | null
  /** Component rendered inside the guest landing <v-row>. Must include its own <v-col> wrapper. Null = not shown. */
  guestFrontPageComponent?: Component | null
  /** Component shown on a user's public profile page. Receives `userId: string` prop. Null = not shown. */
  profileComponent?: Component | null
}
