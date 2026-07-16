import type {Component} from 'vue'
import type {CognitoGroup} from '@amplify/auth/groups'

export type Action = 'create' | 'read' | 'update' | 'delete' | 'admin'

/** Unauthenticated is the baseline for everyone; CognitoGroup covers the rest. */
export type AppGroup = 'Unauthenticated' | CognitoGroup

/** An action, optionally scoped to the caller's own resources via the :own suffix. */
export type ScopedAction = Action | 'create:own' | 'update:own' | 'delete:own'

export interface AppModule {
  /** CASL subject name (matches Amplify model name) */
  readonly key: string
  /** Folder name in src/modules/ and URL segment for auto-routing */
  readonly slug: string
  /** i18n key for the module's display name, e.g. "common.tips" */
  readonly i18nKey?: string
  /** MDI icon identifier for this module */
  readonly icon?: string
  /** Which Cognito groups can perform which actions on this module. Unauthenticated = public baseline. */
  readonly groupActions?: Partial<Record<AppGroup, ScopedAction[]>>
  /** Whether this module is active in this environment */
  enabled(): boolean

  /** If set, this module gets a top-level entry in the side navigation */
  readonly menuItem?: {
    /** Router path, e.g. "/tips" */
    readonly to: string
  }

  /** Component rendered inside the logged-in dashboard <v-row>. Must include its own <v-col> wrapper. Null = not shown. */
  frontPageComponent?: Component | null
  /** Component rendered inside the guest landing module grid. Must include its own <article class="module-card"> wrapper. Null = not shown. */
  guestFrontPageComponent?: Component | null
  /** Component shown on a user's public profile page. Receives `userId: string` prop. Null = not shown. */
  profileComponent?: Component | null
}
