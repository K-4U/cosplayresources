import {beforeEach, describe, expect, it, vi} from 'vitest'
import {avatarKey, memberOwnedStoragePath, MEMBER_OWNED_PREFIXES, tipImageKey} from '@amplify/modules/generic/shared/member-keys'
import {
    imageExtension,
    IMAGE_REENCODE_QUALITY,
    MAX_IMAGE_EDGE,
    planImageReencode,
} from '@/utils/stripImageMetadata'

// Pure parts of the tip image upload: what is re-encoded to drop EXIF/GPS, which key an upload gets, and how the
// keys come back out of the markdown. The canvas itself needs a browser (verified there), not a vitest environment.

describe('planImageReencode', () => {
    it('keeps the format of JPEG, PNG and WebP at quality 0.92', () => {
        for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
            expect(planImageReencode(type, 2000, 1000)).toEqual({type, width: 2000, height: 1000, quality: 0.92})
        }
        expect(IMAGE_REENCODE_QUALITY).toBe(0.92)
    })

    it('never touches GIF (would lose its animation) or SVG (no EXIF)', () => {
        expect(planImageReencode('image/gif', 800, 600)).toBeNull()
        expect(planImageReencode('image/svg+xml', 800, 600)).toBeNull()
    })

    it('turns other decodable rasters into WebP', () => {
        expect(planImageReencode('image/avif', 1000, 500)?.type).toBe('image/webp')
        expect(planImageReencode('image/bmp', 1000, 500)?.type).toBe('image/webp')
        expect(planImageReencode('', 1000, 500)?.type).toBe('image/webp')
    })

    it('caps the long edge at 4096 px keeping the aspect ratio, and never upscales', () => {
        expect(planImageReencode('image/jpeg', 8192, 4096)).toMatchObject({width: MAX_IMAGE_EDGE, height: 2048})
        expect(planImageReencode('image/jpeg', 3000, 12000)).toMatchObject({width: 1024, height: MAX_IMAGE_EDGE})
        expect(planImageReencode('image/jpeg', 4096, 4096)).toMatchObject({width: 4096, height: 4096})
        expect(planImageReencode('image/jpeg', 100, 50)).toMatchObject({width: 100, height: 50})
    })

    it('never produces an empty canvas', () => {
        expect(planImageReencode('image/png', 1, 100000)).toMatchObject({width: 1, height: MAX_IMAGE_EDGE})
    })
})

describe('imageExtension', () => {
    it('comes from the MIME type first', () => {
        expect(imageExtension({type: 'image/jpeg', name: 'IMG_1.HEIC'})).toBe('jpg')
        expect(imageExtension({type: 'image/webp', name: ''})).toBe('webp')
        expect(imageExtension({type: 'image/gif', name: 'party'})).toBe('gif')
        expect(imageExtension({type: 'image/svg+xml', name: 'x'})).toBe('svg')
    })

    it('falls back to a safe name extension, else jpg', () => {
        expect(imageExtension({type: 'image/avif', name: 'photo.AVIF'})).toBe('avif')
        expect(imageExtension({type: '', name: 'no-extension'})).toBe('jpg')
        expect(imageExtension({type: '', name: 'evil.jp/../g'})).toBe('jpg')
        expect(imageExtension({type: '', name: 'long.extensionxx'})).toBe('jpg')
    })
})

describe('member-owned keys', () => {
    it('puts a member folder (the identity pool id) between the prefix and the file', () => {
        expect(tipImageKey('eu-west-1:abc', 'u.jpg')).toBe('public/tips/images/eu-west-1:abc/u.jpg')
        expect(avatarKey('eu-west-1:abc', '1-a.webp')).toBe('profile-pics/eu-west-1:abc/1-a.webp')
    })

    it('maps to the defineStorage path with the {entity_id} token as the last part before the wildcard', () => {
        expect(MEMBER_OWNED_PREFIXES.map(memberOwnedStoragePath)).toEqual([
            'profile-pics/{entity_id}/*',
            'public/tips/images/{entity_id}/*',
            'public/news/images/{entity_id}/*',
        ])
    })
})

describe('uploadMemberImage / extractImageKeysFromContent', () => {
    const upload = vi.fn()
    const strip = vi.fn()

    async function load(identityId: string | undefined) {
        vi.resetModules()
        upload.mockReset().mockResolvedValue(undefined)
        strip.mockReset().mockImplementation(async (file: File) => file)
        vi.doMock('aws-amplify/auth', () => ({fetchAuthSession: async () => ({identityId}), getCurrentUser: async () => ({userId: 'user-1'})}))
        vi.doMock('@/composables/useStorage', () => ({useStorage: () => ({upload})}))
        vi.doMock('@/utils/assetUrl', () => ({getAssetUrl: (key: string) => `https://cdn.test/${key}`}))
        vi.doMock('@/utils/stripImageMetadata', async importOriginal => ({
            ...(await importOriginal<typeof import('@/utils/stripImageMetadata')>()),
            stripImageMetadata: strip,
        }))
        return import('@/utils/memberImageUpload')
    }

    beforeEach(() => vi.resetModules())

    it('uploads the stripped file into the caller\'s own identity folder', async () => {
        const {uploadMemberImage} = await load('eu-west-1:me')
        const original = new File(['raw'], 'cosplay.JPG', {type: 'image/jpeg'})
        const clean = new File(['clean'], 'cosplay.jpg', {type: 'image/jpeg'})
        strip.mockResolvedValueOnce(clean)

        const {key, url} = await uploadMemberImage(original, tipImageKey)

        expect(strip).toHaveBeenCalledWith(original)
        expect(key).toMatch(/^public\/tips\/images\/eu-west-1:me\/[0-9a-f-]{36}\.jpg$/)
        expect(url).toBe(`https://cdn.test/${key}`)
        expect(upload).toHaveBeenCalledWith(expect.objectContaining({path: key, data: clean, options: expect.objectContaining({metadata: {uploader: 'user-1'}})}))
        expect(upload.mock.calls[0]![0].data).not.toBe(original)
    })

    it('does not upload anything when there is no identity id', async () => {
        const {uploadMemberImage} = await load(undefined)
        await expect(uploadMemberImage(new File(['x'], 'a.png', {type: 'image/png'}), tipImageKey)).rejects.toThrow('identityId')
        expect(upload).not.toHaveBeenCalled()
    })

    it('does not upload when the photo cannot be cleaned', async () => {
        const {uploadMemberImage} = await load('eu-west-1:me')
        strip.mockRejectedValueOnce(new Error('The image could not be decoded'))
        await expect(uploadMemberImage(new File(['x'], 'a.heic', {type: 'image/heic'}), tipImageKey)).rejects.toThrow('decoded')
        expect(upload).not.toHaveBeenCalled()
    })

    it('reads image keys back out of the markdown, also when the colon was percent-encoded', async () => {
        const {extractImageKeysFromContent} = await load('x')
        const content = [
            '![a](https://cdn.test/public/tips/images/eu-west-1:me/1.jpg)',
            '![b](https://cdn.test/public/tips/images/eu-west-1%3Ame/2.png)',
            '![c](https://elsewhere.test/3.png)',
        ].join('\n')
        expect(extractImageKeysFromContent(content, 'cdn.test')).toEqual([
            'public/tips/images/eu-west-1:me/1.jpg',
            'public/tips/images/eu-west-1:me/2.png',
        ])
    })
})
