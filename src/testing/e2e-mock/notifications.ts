import {cleanParams} from '../../modules/notifications/declarations'
import {findDeclaration} from '../../modules/notifications/registry'
import {isTypeEnabled} from '../../modules/notifications/registry'
import type {NotificationRequest} from '../../modules/notifications/registry'
import {getMockState, nextMockId} from './state'
import type {JsonRecord} from './state'

/**
 * The mock's stand-in for `notify()` + the notifications Lambda (`amplify/modules/notifications/functions/notifications`): the same rules, in
 * memory and at once (no bus, no queue). Same declarations, same validation, same switches, same fan-out, same "handled"
 * stamp. `create` / `update` go through the model API so the browser's subscriptions fire like AppSync's do.
 */

export interface MockNotifier {
  create(row: JsonRecord): JsonRecord
  update(id: string, fields: JsonRecord): void
  rows(): JsonRecord[]
  settingsOf(userId: string): Record<string, unknown> | undefined
}

/** `dedupeKey` + recipient pairs already sent: the mock's stand-in for the Lambda's deterministic row id. */
const sentDedupe = new Set<string>()

export function mockNotify(env: MockNotifier, request: NotificationRequest & { to?: string }): void {
  const declaration = findDeclaration(request.module, request.type)
  const params = declaration ? cleanParams(declaration, request.params) : null
  if (!declaration || !params) return

  const staff = Object.values(getMockState().auth.usersById)
    .filter((user) => user.groups.some((group) => group === 'Admin' || group === 'Moderator'))
    .map((user) => user.userId)
  const recipients = (declaration.audience === 'user' ? [request.to] : staff)
    .filter((id): id is string => typeof id === 'string' && id !== request.actor)

  for (const owner of recipients) {
    const dedupe = request.dedupeKey ? `${request.dedupeKey}\n${owner}` : undefined
    if (dedupe && sentDedupe.has(dedupe)) continue
    if (!isTypeEnabled(env.settingsOf(owner), request.module, request.type, declaration.mutable)) continue
    if (dedupe) sentDedupe.add(dedupe)
    env.create({
      id: nextMockId('notification'),
      module: request.module,
      type: request.type,
      targetKind: request.target.kind,
      targetId: request.target.id,
      targetKey: `${request.module}#${request.target.kind}#${request.target.id}`,
      params: JSON.stringify(params),
      sentAt: new Date().toISOString(),
      expiresAt: Math.floor(Date.now() / 1000) + 90 * 24 * 3600,
      owner,
    })
  }
}

export function mockMarkHandled(env: MockNotifier, request: { module: string; target: { kind: string; id: string }; by: { name: string } }): void {
  const key = `${request.module}#${request.target.kind}#${request.target.id}`
  for (const row of env.rows()) {
    if (row.targetKey === key && !row.handledAt) env.update(String(row.id), {handledAt: new Date().toISOString(), handledBy: request.by.name})
  }
}

/** Rows for looking at the bell by hand (`VITE_E2E_MOCK_DEMO=true`); the test runs start with none. */
export function demoNotifications(ids: { admin: string; moderator: string; cosplayer: string }, stamp: string): JsonRecord[] {
  const minutesAgo = (minutes: number) => new Date(Date.parse(stamp) - minutes * 60_000).toISOString()
  const row = (id: string, owner: string, type: string, target: { kind: string; id: string }, params: JsonRecord, extra: JsonRecord = {}): JsonRecord => ({
    id, module: 'Store', type, targetKind: target.kind, targetId: target.id, targetKey: `Store#${target.kind}#${target.id}`,
    params: JSON.stringify(params), sentAt: minutesAgo(Number(id.split('-').pop())), expiresAt: Math.floor(Date.parse(stamp) / 1000) + 90 * 24 * 3600,
    owner, createdAt: stamp, updatedAt: stamp, ...extra,
  })
  return [
    row('demo-notification-5', ids.cosplayer, 'suggestionDecided', {kind: 'store', id: 'store-chain'}, {decision: 'accepted', field: 'locations'}),
    row('demo-notification-90', ids.cosplayer, 'suggestionDecided', {kind: 'store', id: 'store-chain'}, {decision: 'declined', field: 'locations', reason: 'incorrect'}, {readAt: stamp}),
    row('demo-notification-12', ids.moderator, 'suggestionFiled', {kind: 'suggestion', id: 'sugg-branch'}, {field: 'locations'}),
    row('demo-notification-300', ids.moderator, 'reportFiled', {kind: 'report', id: 'report-branch'}, {reason: 'branch_closed'}, {handledAt: stamp, handledBy: 'Admin'}),
  ]
}
