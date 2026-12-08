import type {Component} from 'vue'
import type {CognitoGroup} from '@amplify/modules/users/auth/groups'
import type {DraftType} from '@/drafts/types'
import type {FeedbackTarget} from '@/modules/feedback/types'
import type {ModuleNotifications} from './notifications/declarations'
import type {SearchHit, SearchType} from '@/utils/search'

export interface ModuleSearchPresentation {
  readonly type: SearchType
  readonly icon: string
  readonly route: (hit: Pick<SearchHit, 'type' | 'id' | 'slug' | 'title' | 'subtitle'>) => string | null
  readonly facts?: Component<{hit: SearchHit}>
  readonly badge?: {readonly component: Component; readonly show: (hit: SearchHit) => boolean}
  readonly byline?: (hit: SearchHit, translate: (key: string, values: Record<string, string>) => string) =>
    {text: string; highlight: boolean} | null
  readonly imageShape?: 'circle'
  readonly imageFit?: 'contain'
  readonly browseTo?: string
}

/**
 * `report`: file a report or suggested edit about an item of THIS module (granted per target module, see `feedbackTarget`).
 * `review`: work the moderators' feedback queue (granted on `Feedback`). `admin`: open the module's admin pages.
 */
export type Action = 'create' | 'read' | 'update' | 'delete' | 'admin' | 'review' | 'report'

/** Unauthenticated is the baseline for everyone; CognitoGroup covers the rest. */
export type AppGroup = 'Unauthenticated' | CognitoGroup

/** An action, optionally scoped to the caller's own resources via the :own suffix. */
export type ScopedAction = Action | 'create:own' | 'update:own' | 'delete:own'

/** One settings component a module contributes to its card on the Preferences page. */
export interface ModuleSettingsEntry {
  /** Binds to the module's values through `useSettings()`. No props; it renders its own controls. */
  readonly component: Component
  /** CASL check the user must pass to see this entry. Defaults to `read` on the module's own `key`. */
  readonly ability?: {
    readonly action: Action
    /** Defaults to the module's `key`. */
    readonly subject?: string
  }
}

/** One card a module contributes to the /admin hub (see `AppModule.adminComponents`). */
export interface ModuleAdminEntry {
  /** One `<v-card>` (no wrapper, no props): the hub puts it in its grid. It loads whatever it shows (a number, a status) itself. */
  readonly component: Component
  /** CASL check the user must pass to see this card. Defaults to `admin` on the module's own `key`, like the static `adminCard` cards. */
  readonly ability?: {
    readonly action: Action
    /** Defaults to the module's `key`. */
    readonly subject?: string
  }
}

/** One "Go to" action of a module (see `AppModule.goTo`). */
export interface ModuleGoTo {
  /** Small fixed word; the action id is `go.<module slug>.<id>`. */
  readonly id: string
  /** i18n key of the label. */
  readonly labelKey: string
  readonly icon: string
  /** Router path. A function when it depends on who is signed in; returning `null` leaves the action out. */
  readonly to: string | ((who: { username: string | null }) => string | null)
  /** Only for signed-in people. */
  readonly signedIn?: boolean
  /** Listed inset under the module's own `menuItem` entry (and only to those who may read the module). */
  readonly inset?: boolean
}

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

  /**
   * Where else this module sends you, as "Go to" actions of the actions dialog: the views of its list (`?quick=mine`),
   * its pages in the user menu. The module's own `menuItem` is listed by itself; these come on top of it.
   */
  readonly goTo?: readonly ModuleGoTo[]

  /** Component rendered inside the logged-in dashboard <v-row>. Must include its own <v-col> wrapper. Null = not shown. */
  frontPageComponent?: Component | null
  /** Component rendered inside the guest landing module grid. Must include its own <article class="module-card"> wrapper. Null = not shown. */
  guestFrontPageComponent?: Component | null
  /** Component shown on a user's public profile page. Receives `userId: string` prop. Null = not shown. */
  profileComponent?: Component | null

  /**
   * Makes this module's items draftable: autosaved working copies, Publish, the draft banner and the "My drafts"
   * page all pick the module up from here. The class behind it extends `DraftEntity` (see `src/drafts/`).
   */
  readonly draftType?: DraftType<any>

  /**
   * Makes this module's items reportable and open to suggested edits: the report and suggest dialogs, the owner's
   * and the moderators' decide cards and the handled history all pick the module up from here (see `src/modules/feedback/`).
   */
  readonly feedbackTarget?: FeedbackTarget<any>

  /**
   * Settings components shown in this module's card on the Preferences page (rendered in order). Each entry is
   * filtered by its own `ability`; the card is hidden when no entry passes. Values live in `useSettings(key, defaults)`.
   */
  readonly settingsComponents?: readonly ModuleSettingsEntry[]
  /**
   * The notification types this module can send (its `notifications.ts`, pure TypeScript shared with the backend).
   * The Notifications settings, the list rendering and the typed `notify()` all read them; a module with
   * `enabled() === false` produces and lists nothing.
   */
  readonly notifications?: ModuleNotifications
  /** Presentation of this module's site-search results, when searchable. */
  readonly search?: ModuleSearchPresentation
  /**
   * Custom cards in the /admin hub, under this module's heading: for a card that is more than a title and a link (a live
   * count, a status). A plain admin page needs none of this: its `adminCard` page meta makes the card. Each entry is
   * filtered by its own `ability` (default `admin` on the module's `key`).
   */
  readonly adminComponents?: readonly ModuleAdminEntry[]
  /**
   * Live tiles at the top of the /admin hub ("Overview"): a fragment of `<v-col cols="6" md="3">` tiles (no wrapper, no
   * props), each a `<v-card>` linking to its page. Rendered only for people passing `ability` (default `admin` on the
   * module's `key`).
   */
  readonly adminTiles?: ModuleAdminEntry
  /** i18n key for the settings card title. Defaults to `i18nKey`. */
  readonly settingsTitleKey?: string
  /** Sort position of the settings card (lower first, default 100). */
  readonly settingsOrder?: number
}
