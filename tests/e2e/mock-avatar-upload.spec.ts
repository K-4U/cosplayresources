import sharp from 'sharp'
import {expect, test} from './fixtures/mock-mode'
import {gotoInApp, signInRequiringMember} from './helpers/contributeTips'

/** A transparent avatar gets a white background, in the crop dialog and in the saved file (never black, never see-through). */

declare global {
  interface Window {
    __croppedAvatar?: Blob
  }
}

test('a transparent PNG avatar is saved on a white background', async ({page}) => {
  // The mock storage keeps no file contents, so remember what the crop dialog encodes.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, ...rest) {
      original.call(this, (blob) => {
        if (blob) window.__croppedAvatar = blob
        callback(blob)
      }, ...rest)
    }
  })
  await signInRequiringMember(page, 'user')
  await gotoInApp(page, '/profile/@cosplayer/edit')

  // A red square in the middle of an otherwise fully transparent image.
  const red = await sharp({create: {width: 200, height: 200, channels: 3, background: '#ff0000'}}).png().toBuffer()
  const buffer = await sharp({create: {width: 600, height: 600, channels: 4, background: {r: 0, g: 0, b: 0, alpha: 0}}})
    .composite([{input: red, gravity: 'centre'}])
    .png()
    .toBuffer()
  await page.locator('input[type="file"][accept="image/*"]').setInputFiles({name: 'logo.png', mimeType: 'image/png', buffer})

  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.vue-advanced-cropper__background')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(dialog.locator('.vue-circle-stencil__preview')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  // Save is disabled until the photo is loaded; the click waits for it.
  await dialog.getByRole('button', {name: 'Save'}).click()

  await expect.poll(() => page.evaluate(() => window.__E2E_MOCK__!.getState().uploads.length)).toBe(1)
  const bytes = await page.evaluate(async () => [...new Uint8Array(await window.__croppedAvatar!.arrayBuffer())])
  const {data, info} = await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({resolveWithObject: true})
  const pixel = (x: number, y: number) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)]

  const [r, g, b, alpha] = pixel(5, 5)
  expect(Math.min(r!, g!, b!), 'the transparent corner is white').toBeGreaterThan(250)
  expect(alpha).toBe(255)
  const [cr, cg, cb] = pixel(info.width / 2, info.height / 2)
  expect(cr, 'the photo itself is kept').toBeGreaterThan(200)
  expect(Math.max(cg!, cb!)).toBeLessThan(60)
})
