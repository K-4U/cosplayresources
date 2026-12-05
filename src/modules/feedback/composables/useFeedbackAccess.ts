import {computed, toValue, type MaybeRefOrGetter} from 'vue'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useAuth} from '@/modules/users/composables/useAuth'
import {getFeedbackTarget} from '../registry'
import {isModuleEnabled} from '@/modules'

/**
 * Who may do what with the reports of ONE entity, from what its module registered: the same rules a page needs to show the
 * report button, the "N waiting" card and to load the open items (a module where only staff decide must not ask the
 * Lambda for the owner: it would refuse). CASL only decides what the interface offers; the Lambda stays the authority.
 *
 * - `isStaff`: works the queue (`review` on Feedback).
 * - `isOwner`: the person owns the entity (`FeedbackTarget.ownerOf`, default `entity.owner`).
 * - `canDecide`: staff, or the owner of a module that lets its owners decide.
 * - `canReport`: signed out (they are asked to sign in), or `report` on the module AND the module's own `canReport` says yes
 *   (tips and comments: not for their author).
 */
export function useFeedbackAccess(module: string, entity: MaybeRefOrGetter<any | null | undefined>) {
    const {can} = useAbility<AppAbility>()
    const {user} = useAuth()
    const target = getFeedbackTarget(module)

    const isStaff = computed(() => can('review', 'Feedback'))
    const isOwner = computed(() => {
        const current = toValue(entity)
        if (!user.value || !current) return false
        return (target.ownerOf ? target.ownerOf(current) : current.owner) === user.value.userId
    })
    const enabled = computed(() => isModuleEnabled('Feedback') && isModuleEnabled(module))
    const canDecide = computed(() => enabled.value && (isStaff.value || (!target.staffOnly && isOwner.value)))
    const canReport = computed(() => {
        const current = toValue(entity)
        if (!enabled.value || !current) return false
        if (user.value && !can('report', module as never)) return false
        return target.canReport?.(current, {isOwner: isOwner.value, isStaff: isStaff.value}) ?? true
    })

    return {isStaff, isOwner, canDecide, canReport}
}
