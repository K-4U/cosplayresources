import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import type {Item} from '../../shared/dynamo';
import {createLinkPreview, END_MARKER, injectTags, parseRoute, START_MARKER} from './core';
import type {Lookup} from './core';

const origins = {site: 'https://www.example.nl', cdn: 'https://cdn.example.nl'};
const TEMPLATE = `<html><head>${START_MARKER}<title>Site</title>${END_MARKER}</head><body></body></html>`;

function setup(items: Partial<Record<keyof Lookup, Item | Error | 'hang'>> = {}, template: () => Promise<string> = async () => TEMPLATE) {
    const reported: unknown[] = [];
    const answer = (kind: keyof Lookup) => async () => {
        const value = items[kind];
        if (value === 'hang') return new Promise<Item>(() => undefined);
        if (value instanceof Error) throw value;
        return value;
    };
    const render = createLinkPreview({
        lookup: {tip: answer('tip'), store: answer('store'), news: answer('news'), profile: answer('profile')},
        fetchTemplate: template,
        origins,
        report: (error) => reported.push(error),
        lookupTimeoutMs: 20,
    });
    return {render, reported};
}

const meta = (body: string, key: string) => new RegExp(`(?:property|name)="${key}" content="([^"]*)"`).exec(body)?.[1];

describe('parseRoute', () => {
    it('matches the four detail routes and nothing else', () => {
        assert.deepEqual(parseRoute('/tips/abc-1'), {kind: 'tip', key: 'abc-1'});
        assert.deepEqual(parseRoute('/stores/s1/'), {kind: 'store', key: 's1'});
        assert.deepEqual(parseRoute('/news/n1'), {kind: 'news', key: 'n1'});
        assert.deepEqual(parseRoute('/profile/%40Koen'), {kind: 'profile', key: 'Koen'});
        for (const path of ['/', '/tips', '/tips/add', '/tips/t1/edit', '/admin/tips/t1', '/profile/%E0%A4%A']) {
            assert.equal(parseRoute(path), undefined, path);
        }
    });
});

describe('link preview', () => {
    it('gives a live tip its own escaped tags, first image and a large card', async () => {
        const {render} = setup({tip: {published: true, title: 'Foam <armour> & "you"', content: '# Kop\n**Snijden** met een [mes](https://x)', imageKeys: ['', 'tips/a.jpg']}});
        const {statusCode, headers, body} = await render('/tips/t1');
        assert.equal(statusCode, 200);
        assert.match(headers['cache-control'], /max-age/);
        assert.match(body, /<title>Foam &lt;armour&gt; &amp; &quot;you&quot; · Cosplay Resources<\/title>/);
        assert.equal(meta(body, 'og:description'), 'Kop Snijden met een mes');
        assert.equal(meta(body, 'og:image'), 'https://cdn.example.nl/tips/a.jpg');
        assert.equal(meta(body, 'og:url'), 'https://www.example.nl/tips/t1');
        assert.equal(meta(body, 'twitter:card'), 'summary_large_image');
        assert.ok(!body.includes('<title>Site</title>'));
    });

    it('cuts a long description to 160 characters', async () => {
        const {render} = setup({store: {published: true, name: 'Winkel', description: 'woord '.repeat(100)}});
        const description = meta((await render('/stores/s1')).body, 'og:description')!;
        assert.ok(description.length <= 160 && description.endsWith('…'));
    });

    it('falls back to the logo and a small card without a picture (news, svg avatar)', async () => {
        const {render} = setup({
            news: {published: true, title: 'Nieuws', summary: 'Kort'},
            profile: {username: 'koen', bio: '', profilePic: 'profile-pics/u/default-avatar.svg'},
        });
        const news = (await render('/news/n1')).body;
        assert.equal(meta(news, 'og:image'), 'https://www.example.nl/pwa-512x512.png');
        assert.equal(meta(news, 'twitter:card'), 'summary');
        assert.equal(meta(news, 'og:description'), 'Kort');
        const profile = (await render('/profile/koen')).body;
        assert.equal(meta(profile, 'og:image'), 'https://www.example.nl/pwa-512x512.png');
        assert.equal(meta(profile, 'og:description'), 'koen op Cosplay Resources');
    });

    it('serves the site-wide tags for offline, deleted or unknown items', async () => {
        for (const items of [
            {tip: {published: false, title: 'Offline'}},
            {tip: {published: true, title: 'Weg', deletedAt: '2026-01-01'}},
            {tip: undefined},
        ]) {
            const {render} = setup(items);
            assert.equal((await render('/tips/t1')).body, TEMPLATE);
        }
        assert.equal((await setup({news: {title: 'Concept'}}).render('/news/n1')).body, TEMPLATE);
    });

    it('serves the site-wide tags and reports when a lookup fails or is too slow', async () => {
        const failing = setup({store: new Error('dynamo down')});
        assert.equal((await failing.render('/stores/s1')).body, TEMPLATE);
        assert.equal(failing.reported.length, 1);

        const slow = setup({store: 'hang'});
        assert.equal((await slow.render('/stores/s1')).body, TEMPLATE);
        assert.match(String(slow.reported[0]), /longer than/);
    });

    it('reuses a stale index.html when it cannot be fetched again, and throws with none at all', async () => {
        let calls = 0;
        let now = 0;
        const reported: unknown[] = [];
        const render = createLinkPreview({
            lookup: {tip: async () => undefined, store: async () => undefined, news: async () => undefined, profile: async () => undefined},
            fetchTemplate: async () => {
                if (calls++ > 0) throw new Error('offline');
                return TEMPLATE;
            },
            origins, report: (error) => reported.push(error), now: () => now,
        });
        assert.equal((await render('/')).body, TEMPLATE);
        now = 10 * 60_000;
        assert.equal((await render('/')).body, TEMPLATE);
        assert.equal(reported.length, 1);

        await assert.rejects(setup({}, async () => { throw new Error('offline'); }).render('/'));
    });

    it('leaves html without markers alone', () => {
        assert.equal(injectTags('<head></head>', '<title>x</title>'), '<head></head>');
    });
});
