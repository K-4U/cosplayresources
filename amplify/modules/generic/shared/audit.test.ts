import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {writeGroupAudit} from './audit';

describe('group audit', () => {
    it('records who changed which membership of whom, as strings', async () => {
        const puts: Record<string, any>[] = [];
        await writeGroupAudit({put: async (_table, item) => { puts.push(item); }}, 'audit',
            {actor: {sub: 'admin-1', name: 'Boss'}, target: {userId: 'u1', label: 'mod_user'}, groupName: 'Moderator', inGroup: true});
        const {id, createdAt, updatedAt, ...rest} = puts[0]!;
        assert.ok(id && createdAt === updatedAt);
        assert.deepEqual(rest, {
            actorId: 'admin-1', actorName: 'Boss', entityType: 'UserGroup', entityId: 'u1', entityLabel: 'mod_user',
            action: 'update', field: 'Moderator', oldValue: 'false', newValue: 'true', __typename: 'AuditLog',
        });
    });

    it('a failed write throws', async () => {
        await assert.rejects(writeGroupAudit({put: async () => { throw new Error('boom'); }}, 'audit',
            {actor: {sub: 'u1', name: 'me'}, target: {userId: 'u1'}, groupName: 'Cosplayer', inGroup: true}), /boom/);
    });
});
