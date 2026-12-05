import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {createNotifier, HANDLED_DETAIL_TYPE, NOTIFICATION_EVENT_SOURCE, NOTIFY_DETAIL_TYPE} from './notify';

describe('notifier', () => {
    it('puts the typed request on the bus as one event', async () => {
        const sent: any[] = [];
        const {notify, markHandled} = createNotifier({busName: 'bus', client: {send: async (command: any) => { sent.push(command.input); return {FailedEntryCount: 0}; }} as any});
        await notify({module: 'Store', type: 'suggestionDecided', to: 'u1', target: {kind: 'store', id: 's'}, params: {decision: 'approved'}});
        await markHandled({module: 'Store', target: {kind: 'locationSuggestion', id: 'x'}, by: {id: 'm', name: 'Mo'}});
        assert.equal(sent.length, 2);
        assert.equal(sent[0].Entries[0].EventBusName, 'bus');
        assert.equal(sent[0].Entries[0].Source, NOTIFICATION_EVENT_SOURCE);
        assert.equal(sent[0].Entries[0].DetailType, NOTIFY_DETAIL_TYPE);
        assert.equal(JSON.parse(sent[0].Entries[0].Detail).to, 'u1');
        assert.equal(sent[1].Entries[0].DetailType, HANDLED_DETAIL_TYPE);
    });

    it('never throws: a failed hand-over must not fail the moderation action', async () => {
        const {notify} = createNotifier({busName: 'bus', client: {send: async () => { throw new Error('boom'); }} as any});
        await notify({module: 'Store', type: 'suggestionFiled', target: {kind: 'locationSuggestion', id: 'x'}, params: {}});
        const failing = createNotifier({busName: 'bus', client: {send: async () => ({FailedEntryCount: 1, Entries: [{ErrorMessage: 'nope'}]})} as any});
        await failing.notify({module: 'Store', type: 'suggestionFiled', target: {kind: 'locationSuggestion', id: 'x'}, params: {}});
    });
});
