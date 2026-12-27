import type {Locator, Page} from '@playwright/test'
import type {Persona} from './personas'
import {SIGNUP_WITH_INVITE} from './join'

/** The three widths the layout is guarded at: phone, tablet, desktop. */
export const VIEWPORTS = {
  phone: {width: 390, height: 844},
  tablet: {width: 820, height: 1180},
  desktop: {width: 1280, height: 800},
} as const
export type ViewportName = keyof typeof VIEWPORTS

/**
 * The pages whose look must not change unnoticed. `ready` names something that is only there once the page has
 * finished loading its (seeded) data, so a screenshot is never taken of a half-loaded page.
 */
export type CorePage = {name: string; path: string; persona: Persona; ready: (page: Page) => Locator}

export const CORE_PAGES: CorePage[] = [
  {name: 'home-guest', path: '/', persona: 'guest', ready: (p) => p.getByRole('heading', {level: 1})},
  {name: 'home-member', path: '/', persona: 'user', ready: (p) => p.getByText('Welcome back!')},
  {name: 'tips-list', path: '/tips', persona: 'guest', ready: (p) => p.getByText('Prime EVA foam before painting').first()},
  {name: 'tip-detail', path: '/tips/tip-prime', persona: 'guest', ready: (p) => p.getByText('Prime EVA foam before painting').first()},
  {name: 'stores-list', path: '/stores', persona: 'guest', ready: (p) => p.getByText('Foam Depot').first()},
  {name: 'store-detail', path: '/stores/store-foam', persona: 'guest', ready: (p) => p.getByText('Foam Depot').first()},
  {name: 'news-list', path: '/news', persona: 'guest', ready: (p) => p.getByText('Convention season guide').first()},
  {name: 'login', path: '/login', persona: 'guest', ready: (p) => p.getByRole('button', {name: 'Sign in'})},
  {name: 'signup', path: SIGNUP_WITH_INVITE, persona: 'guest', ready: (p) => p.getByRole('textbox', {name: 'Choose a username'})},
  {name: 'add-tip', path: '/tips/add', persona: 'user', ready: (p) => p.getByRole('button', {name: /Go straight to editor/})},
]

/** Waits until the page is fully rendered and still: data shown, network quiet, fonts settled. */
export async function waitUntilSettled(page: Page, ready: Locator) {
  await ready.waitFor({state: 'visible'})
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
}
