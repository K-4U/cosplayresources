import assert from 'node:assert/strict';
import {afterEach, describe, it, mock} from 'node:test';
import type {AppSyncResolverEvent, Context} from 'aws-lambda';
import {handler} from './handler';

async function metadataOf(head: string) {
    mock.method(globalThis, 'fetch', async () =>
        new Response(`<html><head>${head}</head></html>`, {headers: {'content-type': 'text/html; charset=utf-8'}}));
    const event = {arguments: {url: 'https://shop.example.nl/nl/'}} as AppSyncResolverEvent<{url: string}>;
    return await handler(event, {} as Context, () => undefined) as Awaited<ReturnType<typeof handler>> & object;
}

afterEach(() => mock.restoreAll());

describe('fetch-url-metadata: escaped text', () => {
    it('decodes hex entities, also for spaces (kralen.nl)', async () => {
        const result = await metadataOf(`
            <meta property="og:title" content="Kralen&#x20;kopen&#x20;&amp;&#x20;sieraden&#x20;maken&#x20;&#x7C;&#x20;Kralen"/>
            <meta property="og:description" content="&#x20;H&#xE9;t&#x20;creatieve&#x20;walhalla.&#x20;"/>`);
        assert.equal(result?.title, 'Kralen kopen & sieraden maken | Kralen');
        assert.equal(result?.description, 'Hét creatieve walhalla.');
    });

    it('decodes named and decimal entities, and emoji', async () => {
        const result = await metadataOf(`
            <title>Caf&eacute;&nbsp;&rsquo;t Hoekje &#128512;</title>
            <meta name="description" content="Stof &euro;&#32;5 &ndash; &apos;nieuw&apos;">`);
        assert.equal(result?.title, 'Café ’t Hoekje 😀');
        assert.equal(result?.description, "Stof € 5 – 'nieuw'");
    });

    it('decodes once: text about an entity stays as the site shows it', async () => {
        const result = await metadataOf('<title>Typ &amp;lt; voor &lt;</title>');
        assert.equal(result?.title, 'Typ &lt; voor <');
    });

    it('decodes the favicon address', async () => {
        const result = await metadataOf('<link rel="icon" href="/icon.png?w=32&amp;copy=1&#x26;v=2">');
        assert.equal(result?.faviconUrl, 'https://shop.example.nl/icon.png?w=32&copy=1&v=2');
    });
});

describe('fetch-url-metadata: quotes inside the text', () => {
    it('keeps the text after an apostrophe or a double quote, in either attribute order', async () => {
        const result = await metadataOf(`
            <meta property="og:title" content="Let's craft: foto's & more">
            <meta content='De "beste" stoffen' name='description'>`);
        assert.equal(result?.title, "Let's craft: foto's & more");
        assert.equal(result?.description, 'De "beste" stoffen');
    });

    it('falls back when the og: tags are empty', async () => {
        const result = await metadataOf(`
            <meta property="og:title" content=""><title>Foto's</title>
            <meta property="og:description" content=''><meta name="description" content="Pruiken">`);
        assert.equal(result?.title, "Foto's");
        assert.equal(result?.description, 'Pruiken');
    });

    it('finds the icon in either attribute order and quote style', async () => {
        assert.equal((await metadataOf(`<link href='/a.png' rel='shortcut icon'>`))?.faviconUrl, 'https://shop.example.nl/a.png');
        assert.equal((await metadataOf(`<link rel="icon" href="/it's.png">`))?.faviconUrl, "https://shop.example.nl/it's.png");
    });
});
