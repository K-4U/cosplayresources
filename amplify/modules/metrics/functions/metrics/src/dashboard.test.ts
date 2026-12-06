import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {buildDashboard} from './dashboard';
import type {DashboardInput} from './dashboard';

const now = new Date('2026-12-06T12:00:00Z');
const empty: DashboardInput = {
    now, profiles: [], tips: [], stores: [], news: [], comments: [], tipFavourites: [], storeFavourites: [], reports: [], suggestions: [],
    stats: [], groupMembers: {},
};

describe('buildDashboard', () => {
    it('counts sign-ups and contributors per window, returning members in both', () => {
        const result = buildDashboard({
            ...empty,
            profiles: [{userId: 'a', createdAt: '2026-12-01T00:00:00Z'}, {userId: 'b', createdAt: '2026-10-20T00:00:00Z'}],
            tips: [{id: 't1', title: 'T', owner: 'a', published: true, createdAt: '2026-12-02T00:00:00Z'}],
            comments: [{owner: 'a', createdAt: '2026-10-25T00:00:00Z', tipId: 't1'}, {owner: 'b', createdAt: '2026-12-03T00:00:00Z', tipId: 't1', deleted: true}],
        });
        assert.deepEqual(result.community.signups, {current: 1, previous: 1});
        assert.deepEqual(result.community.activeContributors, {current: 1, previous: 1});
        assert.equal(result.community.returningMembers, 1);
        assert.equal(result.items[0].comments, 1);
    });

    it('sums views and favourites from the counters and keeps history of removed items', () => {
        const result = buildDashboard({
            ...empty,
            stats: [
                {day: '2026-12-06', sk: 'ITEM#Tip#gone', views: 3, favouriteAdds: 2},
                {day: '2026-10-20', sk: 'ITEM#Tip#gone', views: 4, favouriteRemoves: 1},
                {day: '2026-12-05', sk: 'GROUP#Cosplayer', joins: 2},
            ],
            groupMembers: {Cosplayer: 5},
        });
        assert.deepEqual(result.engagement.views, {current: 3, previous: 4});
        assert.deepEqual(result.engagement.favouriteRemoves, {current: 0, previous: 1});
        assert.equal(result.items[0].status, 'deleted');
        assert.deepEqual(result.groups, [{group: 'Cosplayer', members: 5, joins: {current: 2, previous: 0}, leaves: {current: 0, previous: 0}}]);
        assert.equal(result.engagement.daily.length, 30);
    });

    it('flags open items older than 7 days and lists the latest decisions', () => {
        const result = buildDashboard({
            ...empty,
            profiles: [{userId: 'm', nickname: 'Mod'}],
            reports: [
                {status: 'open', createdAt: '2026-11-20T00:00:00Z'},
                {status: 'open', createdAt: '2026-12-05T00:00:00Z'},
                {status: 'confirmed', createdAt: '2026-11-01T00:00:00Z', decidedAt: '2026-12-04T00:00:00Z', decidedBy: 'm', reason: 'closed', targetModule: 'Store', targetId: 's'},
            ],
            suggestions: [{status: 'open', createdAt: '2026-12-06T00:00:00Z'}],
        });
        assert.equal(result.moderation.openReports, 2);
        assert.equal(result.moderation.openSuggestions, 1);
        assert.equal(result.moderation.stale, 1);
        assert.equal(result.moderation.oldestOpenAt, '2026-11-20T00:00:00Z');
        assert.equal(result.moderation.decidedLast30Days, 1);
        assert.equal(result.moderation.latestDecisions[0].decidedByName, 'Mod');
    });
});
