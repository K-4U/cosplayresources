import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {buildStorageReport} from './storage';

describe('buildStorageReport', () => {
    it('splits bytes per category, member and tip and lists unlinked images apart', () => {
        const report = buildStorageReport({
            now: new Date('2026-12-06T00:00:00Z'),
            objects: [
                {key: 'public/tips/images/eu:1/a.webp', size: 100, uploader: 'u1'},
                {key: 'public/tips/images/eu:1/orphan.webp', size: 50, uploader: 'u1'},
                {key: 'profile-pics/eu:1/me.png', size: 10, uploader: 'u1'},
                {key: 'featured/resized/x.webp', size: 5},
            ],
            tips: [{id: 't1', title: 'Tip', owner: 'u1', published: true, imageKeys: ['public/tips/images/eu:1/a.webp']}],
            tipDrafts: [],
            profiles: [{userId: 'u1', nickname: 'Ann', profilePic: 'profile-pics/eu:1/me.png'}],
        });
        assert.deepEqual(report.totals, {bytes: 165, objects: 4});
        assert.equal(report.owners[0].name, 'Ann');
        assert.equal(report.owners[0].bytes, 160);
        assert.deepEqual(report.tips.map(tip => [tip.tipId, tip.bytes, tip.status]), [['t1', 100, 'published']]);
        assert.deepEqual([report.unlinked.bytes, report.unlinked.objects], [50, 1]);
        assert.equal(report.today.categories.featured, 5);
    });

    it('attributes by the recorded uploader and merges folders of the same member', () => {
        const report = buildStorageReport({
            now: new Date('2026-12-06T00:00:00Z'),
            objects: [
                {key: 'public/tips/images/eu:1/a.webp', size: 100, uploader: 'u1'},
                {key: 'public/tips/images/eu:2/b.webp', size: 40, uploader: 'u1'},
            ],
            tips: [],
            tipDrafts: [],
            profiles: [{userId: 'u1', nickname: 'Ann'}],
        });
        assert.equal(report.owners.length, 1);
        assert.deepEqual([report.owners[0].userId, report.owners[0].name, report.owners[0].bytes], ['u1', 'Ann', 140]);
    });
});
