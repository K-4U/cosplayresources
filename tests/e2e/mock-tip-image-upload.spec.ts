import sharp from 'sharp'
import {expect, test} from './fixtures/mock-mode'
import {gotoInApp, seedTips, signInRequiringMember} from './helpers/contributeTips'
import type {Page} from '@playwright/test'

/**
 * Images added to a tip in the editor: where they are stored (the member's own identity folder, the only place the
 * storage rules let a member write) and that the photo reaches storage WITHOUT its EXIF data (GPS position, camera).
 * The mock records every upload (path, type, `hasExif`); the rules themselves are asserted in tests/unit/storage-access.test.ts.
 */

/** A phone-style photo: orientation 6, camera make and a GPS position in the EXIF. */
const photoWithLocation = () =>
  sharp({create: {width: 600, height: 400, channels: 3, background: '#cc3366'}})
    .jpeg()
    .withMetadata({
      orientation: 6,
      exif: {
        IFD0: {Make: 'Test Camera Co'},
        IFD3: {GPSLatitudeRef: 'N', GPSLatitude: '52/1 22/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '4/1 53/1 0/1'},
      },
    })
    .toBuffer()

const mockUploads = (page: Page) => page.evaluate(() => window.__E2E_MOCK__!.getState().uploads)

async function addImageToNewTip(page: Page, file: {name: string; mimeType: string; buffer: Buffer}) {
  await gotoInApp(page, '/tips/add')
  await page.getByRole('button', {name: /Go straight to editor/}).click()
  const editor = page.getByRole('textbox', {name: 'Content'})
  await expect(editor).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await page.locator('#md-editor-v3-toolbar-wrapper, .md-editor-toolbar-wrapper').first().getByRole('button', {name: /image/i}).first().click()
  await page.getByText(/Upload/i).first().click()
  await (await chooser).setFiles(file)
}

test.describe('tip image upload', () => {
  test.beforeEach(async ({page}) => {
    await seedTips(page)
    await signInRequiringMember(page, 'user')
  })

  test('a photo is stored in the member\'s own identity folder without EXIF/GPS data', async ({page}) => {
    const buffer = await photoWithLocation()
    expect((await sharp(buffer).metadata()).exif, 'the fixture must carry EXIF').toBeDefined()

    await addImageToNewTip(page, {name: 'IMG_0001.JPG', mimeType: 'image/jpeg', buffer})

    await expect.poll(async () => (await mockUploads(page)).length).toBe(1)
    const [upload] = await mockUploads(page)
    expect(upload!.path).toMatch(/^public\/tips\/images\/mock-identity-mock-user-editor\/[0-9a-f-]{36}\.jpg$/)
    expect(upload!.contentType).toBe('image/jpeg')
    expect(upload!.hasExif).toBe(false)
  })

  test('a GIF is uploaded as it is (re-encoding would flatten the animation)', async ({page}) => {
    const buffer = await sharp({create: {width: 40, height: 30, channels: 3, background: '#33aa66'}}).gif().toBuffer()

    await addImageToNewTip(page, {name: 'party.gif', mimeType: 'image/gif', buffer})

    await expect.poll(async () => (await mockUploads(page)).length).toBe(1)
    const [upload] = await mockUploads(page)
    expect(upload!.path).toMatch(/^public\/tips\/images\/mock-identity-mock-user-editor\/[0-9a-f-]{36}\.gif$/)
    expect(upload).toMatchObject({contentType: 'image/gif', size: buffer.length})
  })
})
