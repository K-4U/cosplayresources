import {MODULES} from '@/modules'
import type {AppModule} from '@/modules/types'
import type {DraftType} from './types'

/** Every draftable entity: a module opts in by setting `AppModule.draftType`. */
export function getDraftTypes(): DraftType<any>[] {
    const modules: readonly AppModule[] = MODULES
    return modules.flatMap(module => module.enabled() && module.draftType ? [module.draftType] : [])
}

export function findDraftType(entityType: string): DraftType<any> | undefined {
    return getDraftTypes().find(type => type.entityType === entityType)
}
