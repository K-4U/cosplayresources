import {afterEach, describe, expect, it, vi} from 'vitest'
import {createMemoryHistory, createRouter} from 'vue-router'
import {getEnabledModules, isModuleEnabled, MODULES} from '@/modules'
import {TipModule} from '@/modules/tips'
import {FeedbackModule} from '@/modules/feedback'
import {UsersModule} from '@/modules/users'
import {getDraftTypes} from '@/drafts/registry'
import {getFeedbackTargets, getFeedbackTarget} from '@/modules/feedback/registry'
import {defineAbilityFor} from '@/plugins/ability'
import {enabledModuleRoutes, isDisabledModulePath} from '@/router/moduleRoutes'

afterEach(() => vi.restoreAllMocks())

describe('module enablement', () => {
  it('retains known modules while excluding a disabled module from projections and abilities', () => {
    vi.spyOn(TipModule, 'enabled').mockReturnValue(false)
    expect(MODULES).toContain(TipModule)
    expect(getEnabledModules()).not.toContain(TipModule)
    expect(isModuleEnabled('Tip')).toBe(false)
    expect(getDraftTypes().some(type => type.subject === 'Tip')).toBe(false)
    expect(getFeedbackTargets().some(target => target.module === 'Tip')).toBe(false)
    expect(defineAbilityFor(['User'], 'one').can('read', 'Tip')).toBe(false)
    expect(defineAbilityFor(['Admin'], 'one').can('read', 'Tip')).toBe(false)
    expect(defineAbilityFor(['Admin'], 'one').can('read', 'Store')).toBe(true)
  })

  it('disables the feedback queue without losing target metadata used by mounted pages', () => {
    vi.spyOn(FeedbackModule, 'enabled').mockReturnValue(false)
    expect(getFeedbackTargets()).toEqual([])
    expect(getFeedbackTarget('Store').module).toBe('Store')
    expect(defineAbilityFor(['User'], 'one').can('report', 'Store')).toBe(false)
    expect(defineAbilityFor(['Admin'], 'one').can('report', 'Store')).toBe(false)
  })

  it('blocks nested and admin URLs, not similarly named paths or logout', () => {
    vi.spyOn(TipModule, 'enabled').mockReturnValue(false)
    for (const path of ['/tips', '/tips/123/edit', '/tips/add/', '/admin/tips', '/admin/tips/materials']) {
      expect(isDisabledModulePath(path, MODULES)).toBe(true)
    }
    expect(isDisabledModulePath('/tipsy', MODULES)).toBe(false)
    expect(isDisabledModulePath('/logout', MODULES)).toBe(false)
    vi.spyOn(UsersModule, 'enabled').mockReturnValue(false)
    expect(isDisabledModulePath('/profile/member/edit', MODULES)).toBe(true)
    expect(isDisabledModulePath('/preferences/password', MODULES)).toBe(true)
    expect(isDisabledModulePath('/logout', MODULES)).toBe(false)
  })

  it('registers enabled routes including nested and admin routes at startup', async () => {
    const component = {template: '<div />'}
    const routes = [
      {path: '/tips/:id/edit', component, name: 'tip-edit'},
      {path: '/admin', component, name: 'admin', children: [
        {path: 'tips/:page', component, name: 'tip-admin'},
        {path: 'core', component, name: 'core-admin'},
      ]},
      {path: '/:pathMatch(.*)*', component, name: 'not-found'},
    ]
    const router = createRouter({history: createMemoryHistory(), routes: enabledModuleRoutes(routes, MODULES)})
    await router.push('/tips/1/edit?from=home#part')
    expect(router.currentRoute.value.name).toBe('tip-edit')
    expect(router.hasRoute('tip-edit')).toBe(true)
    expect(router.hasRoute('tip-admin')).toBe(true)
    expect(router.hasRoute('core-admin')).toBe(true)
    await router.push('/admin/tips/materials')
    expect(router.currentRoute.value.name).toBe('tip-admin')
  })

  it('omits disabled routes and resolves direct URLs to not-found, preserving core routes and logout', async () => {
    vi.spyOn(TipModule, 'enabled').mockReturnValue(false)
    vi.spyOn(UsersModule, 'enabled').mockReturnValue(false)
    const component = {template: '<div />'}
    const routes = [
      {path: '/tips', component, name: 'tips', children: [
        {path: ':id/edit', component, name: 'tip-edit'},
      ]},
      {path: '/admin', component, name: 'admin', children: [
        {path: 'tips/:page', component, name: 'tip-admin'},
        {path: 'core', component, name: 'core-admin'},
      ]},
      {path: '/profile/:username', component, name: 'profile'},
      {path: '/logout', component, name: 'logout'},
      {path: '/', component, name: 'home'},
      {path: '/403', component, name: 'forbidden'},
      {path: '/:pathMatch(.*)*', component, name: 'not-found'},
    ]
    const router = createRouter({history: createMemoryHistory(), routes: enabledModuleRoutes(routes, MODULES)})
    expect(router.hasRoute('tips')).toBe(false)
    expect(router.hasRoute('tip-edit')).toBe(false)
    expect(router.hasRoute('tip-admin')).toBe(false)
    expect(router.hasRoute('core-admin')).toBe(true)
    expect(router.hasRoute('profile')).toBe(false)
    expect(router.hasRoute('logout')).toBe(true)
    for (const path of ['/tips', '/tips/123/edit?x=1#section', '/admin/tips/materials', '/profile/member']) {
      await router.push(path)
      expect(router.currentRoute.value.name).toBe('not-found')
    }
    await router.push('/logout')
    expect(router.currentRoute.value.name).toBe('logout')
    await router.push('/admin/core')
    expect(router.currentRoute.value.name).toBe('core-admin')
  })
})
