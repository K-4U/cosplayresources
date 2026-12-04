import type {App} from 'vue'
import {setupDevtoolsPlugin} from '@vue/devtools-api'
import {ability} from './casl'
import {ACTIONS, MODULES} from './ability'

const INSPECTOR_ID = 'cosplay-permissions'

export function installPermissionsDevtools(app: App) {
    setupDevtoolsPlugin(
        {
            id: INSPECTOR_ID,
            label: 'Permissions',
            packageName: 'cosplay-resources',
            homepage: 'https://github.com/K-4U/cosplayresources',
            logo: 'https://vuejs.org/images/logo.png',
            app,
        },
        (api) => {
            api.addInspector({
                id: INSPECTOR_ID,
                label: 'Permissions',
                icon: 'security',
            })

            api.on.getInspectorTree((payload) => {
                if (payload.inspectorId !== INSPECTOR_ID) return

                const rules = ability.rules

                payload.rootNodes = [
                    {
                        id: 'summary',
                        label: '📋 Access Summary',
                        children: [...MODULES].map((m) => {
                            const actions = (ACTIONS as readonly string[]).filter((a) =>
                                ability.can(a as any, m.key as any),
                            )
                            const hasAccess = actions.length > 0
                            return {
                                id: `module-${m.key}`,
                                label: `${hasAccess ? '✅' : '❌'} ${m.slug}`,
                                tags: actions.map((a) => ({
                                    label: a,
                                    textColor: 0xffffff,
                                    backgroundColor: hasAccess ? 0x1976d2 : 0x888888,
                                })),
                            }
                        }),
                    },
                    {
                        id: 'raw-rules',
                        label: `⚙️ Raw Rules (${rules.length})`,
                        children: rules.map((rule, i) => ({
                            id: `rule-${i}`,
                            label: `${rule.inverted ? 'cannot' : 'can'} ${Array.isArray(rule.action) ? rule.action.join(', ') : rule.action} ${Array.isArray(rule.subject) ? rule.subject.join(', ') : rule.subject}`,
                        })),
                    },
                ]
            })

            api.on.getInspectorState((payload) => {
                if (payload.inspectorId !== INSPECTOR_ID) return

                if (payload.nodeId === 'summary') {
                    payload.state = {
                        'ability': [
                            {
                                key: 'total rules',
                                value: ability.rules.length,
                            },
                            {
                                key: 'is Admin',
                                value: ability.can('admin', 'all' as any),
                            },
                        ],
                    }
                    return
                }

                if (payload.nodeId.startsWith('module-')) {
                    const key = payload.nodeId.replace('module-', '')
                    const mod = [...MODULES].find((m) => m.key === key)
                    if (!mod) return

                    payload.state = {
                        [mod.slug]: (ACTIONS as readonly string[]).map((action) => ({
                            key: action,
                            value: ability.can(action as any, key as any),
                        })),
                    }
                    return
                }

                if (payload.nodeId.startsWith('rule-')) {
                    const idx = parseInt(payload.nodeId.replace('rule-', ''))
                    const rule = ability.rules[idx]
                    if (!rule) return
                    payload.state = {
                        rule: [
                            {key: 'action', value: rule.action},
                            {key: 'subject', value: rule.subject},
                            {key: 'inverted', value: rule.inverted},
                            {key: 'conditions', value: rule.conditions ?? null},
                        ],
                    }
                }
            })

            // Refresh inspector when ability changes
            ability.on('updated', () => {
                api.sendInspectorTree(INSPECTOR_ID)
                api.sendInspectorState(INSPECTOR_ID)
            })
        },
    )
}
