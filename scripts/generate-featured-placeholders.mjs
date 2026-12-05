#!/usr/bin/env node
/**
 * Generates the abstract, text-free placeholder photos for the featured-cosplay sandbox seed.
 * Pure geometry in the Kraft palette drawn as SVG and rasterised with sharp: no person, no third-party artwork,
 * so there are no licensing concerns.
 *
 * Output mirrors the real S3 key layout (`featured/resized/{w}/{id}/{version}.webp`):
 *   amplify/modules/featured/seed/featured-placeholders/{480,960,1600}/{id}/{version}.webp
 *
 * Keep ids/version/dimensions in sync with amplify/modules/featured/seed/data/FeaturedCosplay.json (the script prints the
 * values to use). Deterministic: re-running yields identical output for the same sharp version.
 *
 *   npm run generate:featured-placeholders
 */
import sharp from 'sharp';
import {mkdirSync, rmSync, statSync} from 'fs';
import {dirname, join} from 'path';
import {fileURLToPath} from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outRoot = join(root, 'amplify', 'modules', 'featured', 'seed', 'featured-placeholders');

const VERSION = 'seed-v1';
const WIDTHS = [480, 960, 1600];
const MASTER_W = 1600;
const MASTER_H = 1200; // 4:3 landscape
const QUALITY = 70;
const MAX_BYTES = 60 * 1024;

const CREAM = '#F5EFE6';
const TERRACOTTA = '#B5502F';
const OLIVE = '#5C6B3C';
const INK = '#2A241E';

/** Each composition is the inner SVG markup of a 1600x1200 canvas. */
const compositions = {
    'featured-seed-1': () => `
        <defs>
            <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="${CREAM}"/><stop offset="1" stop-color="#E6D6BE"/>
            </linearGradient>
            <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="${TERRACOTTA}"/><stop offset="1" stop-color="#D98A5E"/>
            </linearGradient>
        </defs>
        <rect width="1600" height="1200" fill="url(#bg)"/>
        <circle cx="1040" cy="470" r="300" fill="url(#sun)"/>
        <path d="M0 860 Q 260 640 520 820 T 1040 800 T 1600 760 V1200 H0 Z" fill="${OLIVE}" opacity="0.85"/>
        <path d="M0 980 Q 340 820 700 960 T 1600 900 V1200 H0 Z" fill="${INK}" opacity="0.9"/>
        ${dots(180, 170, 9, 4, 64, INK, 0.18)}`,

    'featured-seed-2': () => `
        <defs>
            <linearGradient id="bg" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stop-color="${OLIVE}"/><stop offset="1" stop-color="#8A9A5B"/>
            </linearGradient>
        </defs>
        <rect width="1600" height="1200" fill="url(#bg)"/>
        <polygon points="0,1200 620,260 1240,1200" fill="${CREAM}" opacity="0.92"/>
        <polygon points="520,1200 1130,420 1600,1200" fill="${TERRACOTTA}" opacity="0.95"/>
        <polygon points="1000,1200 1360,700 1600,1200" fill="${INK}" opacity="0.88"/>
        <circle cx="300" cy="260" r="110" fill="${CREAM}" opacity="0.85"/>
        ${stripes(0, 1040, 1600, 6, 22, CREAM, 0.14)}`,

    'featured-seed-3': () => `
        <defs>
            <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="${INK}"/><stop offset="1" stop-color="#4A3B30"/>
            </linearGradient>
            <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stop-color="${TERRACOTTA}" stop-opacity="0.95"/>
                <stop offset="1" stop-color="${TERRACOTTA}" stop-opacity="0"/>
            </radialGradient>
        </defs>
        <rect width="1600" height="1200" fill="url(#bg)"/>
        <circle cx="800" cy="600" r="560" fill="url(#glow)"/>
        <circle cx="800" cy="600" r="380" fill="none" stroke="${CREAM}" stroke-width="14" opacity="0.8"/>
        <circle cx="800" cy="600" r="250" fill="none" stroke="${OLIVE}" stroke-width="40" opacity="0.9"/>
        <circle cx="800" cy="600" r="110" fill="${CREAM}"/>
        ${dots(120, 120, 11, 8, 128, CREAM, 0.2)}`,

    'featured-seed-4': () => `
        <defs>
            <linearGradient id="bg" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#E6D6BE"/><stop offset="1" stop-color="${CREAM}"/>
            </linearGradient>
        </defs>
        <rect width="1600" height="1200" fill="url(#bg)"/>
        <rect x="140" y="160" width="520" height="880" rx="40" fill="${OLIVE}"/>
        <rect x="560" y="260" width="520" height="780" rx="40" fill="${TERRACOTTA}" opacity="0.95"/>
        <rect x="980" y="360" width="480" height="680" rx="40" fill="${INK}" opacity="0.92"/>
        <circle cx="400" cy="420" r="120" fill="${CREAM}" opacity="0.9"/>
        <circle cx="820" cy="520" r="90" fill="${CREAM}" opacity="0.9"/>
        <circle cx="1220" cy="600" r="70" fill="${CREAM}" opacity="0.9"/>
        ${stripes(0, 1090, 1600, 4, 18, INK, 0.16)}`,
};

/** Grid of small dots (text-free pattern). */
function dots(x0, y0, cols, rows, step, color, opacity) {
    let out = '';
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            out += `<circle cx="${x0 + c * step}" cy="${y0 + r * step}" r="7" fill="${color}" opacity="${opacity}"/>`;
        }
    }
    return out;
}

/** Horizontal stripes. */
function stripes(x, y0, width, count, step, color, opacity) {
    let out = '';
    for (let i = 0; i < count; i++) {
        out += `<rect x="${x}" y="${y0 + i * step}" width="${width}" height="6" fill="${color}" opacity="${opacity}"/>`;
    }
    return out;
}

rmSync(outRoot, {recursive: true, force: true});

let total = 0;
for (const [id, composition] of Object.entries(compositions)) {
    const svg = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${MASTER_W}" height="${MASTER_H}" viewBox="0 0 ${MASTER_W} ${MASTER_H}">${composition()}</svg>`,
    );
    for (const width of WIDTHS) {
        const dir = join(outRoot, String(width), id);
        mkdirSync(dir, {recursive: true});
        const file = join(dir, `${VERSION}.webp`);
        const height = Math.round((width * MASTER_H) / MASTER_W);
        await sharp(svg)
            .resize(width, height)
            .webp({quality: QUALITY, effort: 6})
            .toFile(file);
        const size = statSync(file).size;
        total += size;
        if (size > MAX_BYTES) throw new Error(`${file} is ${size} bytes (> ${MAX_BYTES})`);
        console.log(`${String(size).padStart(6)} B  ${width}x${height}  ${file.replace(root + '/', '')}`);
    }
}
console.log(`\nTotal ${(total / 1024).toFixed(1)} KB. FeaturedCosplay.json: imageVersion "${VERSION}", imageWidth ${MASTER_W}, imageHeight ${MASTER_H}.`);
