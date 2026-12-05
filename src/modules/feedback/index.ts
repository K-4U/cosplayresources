import type {AppModule} from '../types'

/**
 * The generic reports and suggested edits engine (`./registry.ts`, `./types.ts`, the dialogs and cards in `./components/`).
 * It has no pages and no list of its own: the module exists so that the engine has a CASL subject, a place in `MODULES` and one
 * folder. A module that takes reports and suggestions registers a `feedbackTarget` on its own `AppModule` (see `./types.ts`).
 * Anyone signed in may file (`create`, backed by the `reportTarget` and `suggestEdit` mutations); deciding is the target's
 * owner plus the staff of the target's own module, so it is not an action here.
 * The report buttons do not check `can('create', 'Feedback')` yet: a guest still gets the sign-in dialog, not a hidden button.
 */
export const FeedbackModule = {
  key: 'Feedback',
  slug: 'feedback',
  i18nKey: 'feedback.title',
  icon: 'mdi:message-alert',
  groupActions: {
    User: ['create'],
  },
  enabled: () => true,
} satisfies AppModule
