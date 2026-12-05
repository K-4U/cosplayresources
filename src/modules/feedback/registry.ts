import {getEnabledModules, isModuleEnabled, MODULES} from '@/modules'
import type {AppModule} from '@/modules/types'
import type {FeedbackTarget, RegisteredFeedbackTarget} from './types'

/** One object per declaration, so a target keeps its identity from one call to the next. */
const registered = new WeakMap<FeedbackTarget, RegisteredFeedbackTarget>()

function register(module: AppModule, target: FeedbackTarget): RegisteredFeedbackTarget {
    let entry = registered.get(target)
    if (!entry) {
        entry = {...target, module: module.key}
        registered.set(target, entry)
    }
    return entry
}

/** Every module that takes reports and suggested edits: a module opts in by setting `AppModule.feedbackTarget`. */
export function getFeedbackTargets(): RegisteredFeedbackTarget[] {
    if (!isModuleEnabled('Feedback')) return []
    return getEnabledModules().flatMap(module => module.feedbackTarget ? [register(module, module.feedbackTarget)] : [])
}

/** The target of a module key (`Store`). A module that never registered one is a programming error. */
export function getFeedbackTarget(module: string): RegisteredFeedbackTarget {
    const targetModule: AppModule | undefined = MODULES.find(candidate => candidate.key === module)
    const target = targetModule?.feedbackTarget ? register(targetModule, targetModule.feedbackTarget) : undefined
    if (!target) throw new Error(`No feedback target is registered for the module "${module}"`)
    return target
}
