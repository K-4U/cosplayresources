import type {Page} from '@playwright/test'
import {expect, test} from './fixtures/visual-mode'
import {CORE_PAGES, VIEWPORTS, waitUntilSettled} from './helpers/corePages'
import {openAs, seedBrowseData} from './helpers/browse'
import {completeAccountStep, fillPasswordStep, NEW_ACCOUNT, nextButton, SIGNUP_CODE, SIGNUP_WITH_INVITE, typeCode} from './helpers/join'

/**
 * STRUCTURAL layout guards on the core pages at phone / tablet / desktop width. No baselines and no pixels: these
 * hold on any machine, so they run in the normal suite. They catch what a screenshot would only call "changed":
 *   1. the page scrolls sideways,
 *   2. a control sits partly outside the screen,
 *   3. two controls, or two cards, overlap each other.
 * (The look itself is guarded by visual.spec.ts.)
 */
test.beforeEach(async ({page}) => {
  await seedBrowseData(page)
})

type Finding = {kind: 'sideways-scroll' | 'off-screen' | 'overlap'; detail: string}

async function inspectLayout(page: Page): Promise<Finding[]> {
  return page.evaluate(() => {
    const findings: {kind: 'sideways-scroll' | 'off-screen' | 'overlap'; detail: string}[] = []
    const vw = window.innerWidth

    const overflow = document.documentElement.scrollWidth - vw
    if (overflow > 1) findings.push({kind: 'sideways-scroll', detail: `the page is ${overflow}px wider than the screen`})

    const label = (el: Element) => `<${el.tagName.toLowerCase()}> "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`
    const isPinned = (el: Element) => {
      for (let p: Element | null = el; p; p = p.parentElement) {
        const position = getComputedStyle(p).position
        if (position === 'fixed' || position === 'sticky') return true
      }
      return false
    }
    const insideScroller = (el: Element) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const style = getComputedStyle(p)
        if (/(auto|scroll)/.test(style.overflowX) && p.scrollWidth > p.clientWidth) return true
      }
      return false
    }
    const isField = (el: Element) => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)

    const selector = 'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=tab], [role=switch], [role=checkbox], [role=radio]'
    const boxes: {el: Element; r: DOMRect; pinned: boolean; scrolls: boolean}[] = []
    for (const el of document.querySelectorAll(selector)) {
      if (el.closest('[class*="vue-devtools"], [aria-hidden="true"], [inert]')) continue
      // Wizard step indicators: Vuetify gives each an 80px hit area on a ~69px pitch, so neighbours overlap by design.
      if (el.closest('.v-stepper-item')) continue
      const style = getComputedStyle(el)
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue
      const r = el.getBoundingClientRect()
      if (r.width < 4 || r.height < 4) continue // visually hidden inputs (sr-only) are 1px
      boxes.push({el, r, pinned: isPinned(el), scrolls: insideScroller(el)})
    }

    for (const {el, r, pinned, scrolls} of boxes) {
      if (pinned || scrolls) continue
      if (r.left < -1 || r.right > vw + 1) findings.push({kind: 'off-screen', detail: `${label(el)} spans ${Math.round(r.left)}..${Math.round(r.right)}px on a ${vw}px screen`})
    }

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!
        const b = boxes[j]!
        if (a.pinned || b.pinned) continue
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue // a link around a button is fine
        if ((isField(a.el) || isField(b.el)) && a.el.closest('.v-input, .v-field, label') && a.el.closest('.v-input, .v-field, label') === b.el.closest('.v-input, .v-field, label')) continue // an icon button inside its own text field
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (w > 2 && h > 2) findings.push({kind: 'overlap', detail: `${label(a.el)} overlaps ${label(b.el)} (${Math.round(w)}x${Math.round(h)}px)`})
      }
    }
    // Cards must not sit on top of each other (a card's own controls can be fine while the card itself covers a neighbour).
    const cards = [...document.querySelectorAll('.v-card')]
      .filter((el) => !el.closest('[aria-hidden="true"], [inert]') && getComputedStyle(el).visibility !== 'hidden' && !isPinned(el))
      .map((el) => ({el, r: el.getBoundingClientRect()}))
      .filter(({r}) => r.width > 8 && r.height > 8)
    for (let i = 0; i < cards.length; i++) {
      for (let j = i + 1; j < cards.length; j++) {
        const a = cards[i]!
        const b = cards[j]!
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (w > 2 && h > 2) findings.push({kind: 'overlap', detail: `card ${label(a.el)} overlaps card ${label(b.el)} (${Math.round(w)}x${Math.round(h)}px)`})
      }
    }
    return findings
  })
}

for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
  for (const core of CORE_PAGES) {
    test(`${core.name} at ${viewportName}: no sideways scroll, nothing off-screen, no overlapping controls`, async ({page}) => {
      await page.setViewportSize(viewport)
      await openAs(page, core.persona, core.path)
      await waitUntilSettled(page, core.ready(page))

      const findings = await inspectLayout(page)
      expect(findings, findings.map((f) => `${f.kind}: ${f.detail}`).join('\n')).toEqual([])
    })
  }
}

for (const width of [320, 390, 1440]) {
  test(`signup fields stay inside the centered card at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 900})
    await page.goto(SIGNUP_WITH_INVITE)
    // The step window slides: right after a step change the active item is still mid-transition, so retry until it settled.
    const checkFields = () => expect(async () => {
      const bounds = await page.evaluate(() => {
        const card = document.querySelector('.v-stepper')?.closest('.v-card')
        if (!card) throw new Error('Signup card not found')
        const frame = card.getBoundingClientRect()
        const fields = [...card.querySelectorAll('.v-window-item--active .v-field')].map((field) => {
          const box = field.getBoundingClientRect()
          return {left: box.left, right: box.right}
        })
        return {left: frame.left, right: frame.right, fields, scrollWidth: document.documentElement.scrollWidth}
      })
      expect(bounds.fields.length).toBeGreaterThan(0)
      expect(Math.abs((bounds.left + bounds.right) / 2 - width / 2)).toBeLessThan(2)
      expect(bounds.scrollWidth).toBeLessThanOrEqual(width)
      for (const field of bounds.fields) {
        expect(field.left).toBeGreaterThanOrEqual(bounds.left)
        expect(field.right).toBeLessThanOrEqual(bounds.right)
      }
    }).toPass()

    await expect(page.getByRole('textbox', {name: 'Choose a username'})).toBeVisible()
    await checkFields()
    await completeAccountStep(page, NEW_ACCOUNT.username, NEW_ACCOUNT.email)
    await checkFields()
    await fillPasswordStep(page, NEW_ACCOUNT.password)
    await nextButton(page).click()
    await typeCode(page, SIGNUP_CODE)
    await expect(page.getByText('Your cosplay identity')).toBeVisible()
    await checkFields()
  })
}

test('signup focus and error outlines stay inside the field borders', async ({page}) => {
  await page.goto(SIGNUP_WITH_INVITE)
  const username = page.getByRole('textbox', {name: 'Choose a username'})
  const email = page.getByRole('textbox', {name: 'Email address'})
  const expectInsetOutline = async (input: typeof username) => {
    const outline = await input.evaluate((element) => {
      const field = element.closest('.v-field')
      if (!field) throw new Error('Field not found')
      const style = getComputedStyle(field)
      return {style: style.outlineStyle, width: parseFloat(style.outlineWidth), offset: parseFloat(style.outlineOffset)}
    })
    expect(outline.style).toBe('solid')
    expect(outline.width).toBeGreaterThanOrEqual(2)
    expect(outline.offset + outline.width).toBeLessThanOrEqual(0)
  }

  await username.focus()
  await expectInsetOutline(username)
  await email.focus()
  await expectInsetOutline(email)
  await username.fill('cosplayer')
  await expect(page.getByText('Username is already taken')).toBeVisible()
  await email.focus()
  await expectInsetOutline(username)
})
