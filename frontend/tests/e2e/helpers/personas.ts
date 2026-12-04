import {expect, type Page} from '@playwright/test'

export type Persona = 'guest' | 'user' | 'user2' | 'admin' | 'moderator'

const CREDENTIALS: Record<Exclude<Persona, 'guest'>, {username: string; password: string}> = {
  user: {username: 'cosplayer', password: 'Password123!'},
  user2: {username: 'maker2', password: 'Password123!'},
  admin: {username: 'admin', password: 'Password123!'},
  moderator: {username: 'moderator', password: 'Password123!'},
}

export async function signInAsPersona(page: Page, persona: Persona) {
  const username = persona === 'guest' ? null : CREDENTIALS[persona].username
  const usedMockSessionSwitch = await page.evaluate((nextUsername) => {
    if (!window.__E2E_MOCK__?.setCurrentUser) return false
    window.__E2E_MOCK__.setCurrentUser(nextUsername)
    return true
  }, username)

  if (usedMockSessionSwitch) {
    await page.goto(persona === 'guest' ? '/login' : '/')
    await expect(page).toHaveURL(persona === 'guest' ? '/login' : '/')
    return
  }

  if (persona === 'guest') {
    await page.goto('/logout')
    await expect(page).toHaveURL('/login')
    return
  }

  const credentials = CREDENTIALS[persona]
  await page.goto('/login')
  await page.getByRole('textbox', {name: 'Username or email'}).fill(credentials.username)
  await page.getByRole('textbox', {name: 'Password'}).fill(credentials.password)
  await page.getByRole('textbox', {name: 'Password'}).press('Enter')
  await expect(page).toHaveURL('/')
}
