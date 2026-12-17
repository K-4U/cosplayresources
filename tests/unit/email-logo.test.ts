import {describe, expect, it} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import sharp from 'sharp'
import {buildEmail} from '../../amplify/modules/users/email-builder'

const publicDir = join(import.meta.dirname, '..', '..', 'public')

describe('email header logo', () => {
  const html = buildEmail({subject: 's', bodyHtml: '<p>x</p>'})

  it('requests nothing from a font host', () => {
    expect(html).not.toMatch(/googleapis|gstatic/)
  })

  it('shows public/email-logo.png at 1/3 of its real size', async () => {
    const tag = html.match(/<img src="[^"]*email-logo\.png" width="(\d+)" height="(\d+)"/)
    expect(tag).not.toBeNull()
    const {width, height} = await sharp(join(publicDir, 'email-logo.png')).metadata()
    expect([width, height]).toEqual([Number(tag![1]) * 3, Number(tag![2]) * 3])
  })

  it('keeps the SVG source next to the PNG', () => {
    expect(readFileSync(join(publicDir, 'email-logo.svg'), 'utf8')).toContain('<svg')
  })
})
