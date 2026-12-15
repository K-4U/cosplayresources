import {expect, test} from './fixtures/mock-mode'
import {signInAsPersona} from './helpers/personas'

// `E` edits and `F` favourites on a tip's and a store's detail page.
const ITEMS = [
  {kind: 'tip', path: '/tips/prime-eva-foam-before-painting', editPath: '/tips/prime-eva-foam-before-painting/edit', heart: /Favourites$/},
  {kind: 'store', path: '/stores/foam-depot', editPath: '/stores/foam-depot/edit', heart: /Favourites$/},
]

for (const item of ITEMS) {
  test.describe(`${item.kind} detail shortcuts`, () => {
    test('F adds and removes the favourite, like clicking the heart', async ({page}) => {
      await signInAsPersona(page, 'user')
      await page.goto(item.path)
      const heart = page.getByRole('button', {name: item.heart})
      await expect(heart).toHaveAttribute('aria-pressed', /.*/)
      const before = await heart.getAttribute('aria-pressed')

      await page.keyboard.press('f')
      await expect(heart).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true')
      await page.keyboard.press('Shift+F') // shifted: left alone
      await page.keyboard.press('F')
      await expect(heart).toHaveAttribute('aria-pressed', before)
    })

    test('E opens the editor for someone who may edit', async ({page}) => {
      await signInAsPersona(page, 'admin')
      await page.goto(item.path)
      await expect(page.getByRole('heading', {level: 1})).toBeVisible()

      await page.keyboard.press('e')
      await expect(page).toHaveURL(item.editPath)
    })

    test('E and F do nothing for a guest', async ({page}) => {
      await signInAsPersona(page, 'guest')
      await page.goto(item.path)
      await expect(page.getByRole('heading', {level: 1})).toBeVisible()

      await page.keyboard.press('e')
      await page.keyboard.press('f')
      await expect(page).toHaveURL(item.path)
      await expect(page.getByRole('button', {name: item.heart})).toHaveCount(0)
    })

    test('typing e or f in a text field is just typing', async ({page}) => {
      await signInAsPersona(page, 'admin')
      await page.goto(item.path)
      // The comment box (a contenteditable editor) is the field every detail page has.
      const field = page.getByRole('textbox', {name: 'Add your thoughts...'})
      // The comment section settles after load and can swallow the first click, so click until it has focus.
      await expect(async () => {
        await field.scrollIntoViewIfNeeded()
        await field.click()
        await expect(field).toBeFocused({timeout: 1000})
      }).toPass()

      await page.keyboard.type('effect')
      await expect(page).toHaveURL(item.path)
      await expect(field).toContainText('effect')
    })
  })
}
