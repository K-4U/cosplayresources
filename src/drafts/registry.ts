import {getEnabledModules} from '@/modules'
import type {DraftType} from './types'

/** Every draftable entity: a module opts in by setting `AppModule.draftType`. */
export function getDraftTypes(): DraftType<any>[] {
    return getEnabledModules().flatMap(module => module.draftType ? [module.draftType] : [])
}

export function findDraftType(entityType: string): DraftType<any> | undefined {
    return getDraftTypes().find(type => type.entityType === entityType)
}
