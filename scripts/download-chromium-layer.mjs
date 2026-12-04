#!/usr/bin/env node
/**
 * Downloads the @sparticuz/chromium Lambda layer zip if not already present.
 * Run automatically via `npm run postinstall` or manually via `npm run download-chromium`.
 */
import {createWriteStream, existsSync, mkdirSync} from 'fs';
import {pipeline} from 'stream/promises';
import {dirname, join} from 'path';
import {fileURLToPath} from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const VERSION = '133.0.0';
const URL = `https://github.com/Sparticuz/chromium/releases/download/v${VERSION}/chromium-v${VERSION}-layer.zip`;
// Consumed by infra/ (CosplayResourcesStack, screenshot function layer).
const DEST = join(__dirname, '..', 'infra', 'layers', `chromium-v${VERSION}-layer.zip`);

if (existsSync(DEST)) {
    console.log(`[chromium-layer] Already exists: ${DEST}`);
    process.exit(0);
}

mkdirSync(dirname(DEST), {recursive: true});

console.log(`[chromium-layer] Downloading chromium v${VERSION} layer...`);
console.log(`[chromium-layer] From: ${URL}`);

async function download(url, dest) {
    const res = await fetch(url, {redirect: 'follow'});
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
    await pipeline(res.body, createWriteStream(dest));
}

try {
    await download(URL, DEST);
    console.log(`[chromium-layer] Saved to: ${DEST}`);
} catch (err) {
    console.error(`[chromium-layer] Failed: ${err.message}`);
    process.exit(1);
}
