import {MODULES} from '@/modules'
import type {AppModule} from '@/modules/types'
import type {FeedbackTarget} from './types'

/** Every module that takes reports and suggested edits: a module opts in by setting `AppModule.feedbackTarget`. */
export function getFeedbackTargets(): FeedbackTarget[] {
    const modules: readonly AppModule[] = MODULES
    return modules.flatMap(module => module.enabled() && module.feedbackTarget ? [module.feedbackTarget] : [])
}

/** The target of a module key (`Store`). A module that never registered one is a programming error. */
export function getFeedbackTarget(module: string): FeedbackTarget {
    const target = getFeedbackTargets().find(candidate => candidate.module === module)
    if (!target) throw new Error(`No feedback target is registered for the module "${module}"`)
    return target
}
