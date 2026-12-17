#!/usr/bin/env node
/**
 * Generates the wordmark (not committed: runs on `npm install` / `npm ci`, so every build has it) used as the header of every email: public/email-logo.svg (the source) and public/email-logo.png
 * (what the emails show; Gmail and Outlook render no SVG and no web fonts).
 *
 * The letters are Fraunces 700 taken from the self-hosted @fontsource-variable file and converted to outlines, so the SVG
 * needs no font installed and renders the same everywhere. Colours match BRAND_PRIMARY and TEXT_COLOR in
 * amplify/modules/users/email-builder.ts. The PNG is rendered at 3x; the email shows it at DISPLAY_* (printed below).
 *
 *   npm run generate:email-logo   (after changing the wordmark; the script itself is the source)
 */
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import * as fontkit from 'fontkit';
import sharp from 'sharp';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const FONT = join(root, 'node_modules/@fontsource-variable/fraunces/files/fraunces-latin-opsz-normal.woff2');
const FONT_SIZE = 28;
const LETTER_SPACING = -0.4;
const PADDING = 2;
const SCALE = 3;
const PARTS = [
    {text: 'Cosplay', color: '#B5502F'},
    {text: 'Resources', color: '#1A1A1A'},
];

const font = fontkit.create(readFileSync(FONT)).getVariation({wght: 700, opsz: FONT_SIZE});
const unit = FONT_SIZE / font.unitsPerEm;

let x = PADDING;
const paths = [];
for (const {text, color} of PARTS) {
    const run = font.layout(text);
    let d = '';
    run.glyphs.forEach((glyph, i) => {
        const position = run.positions[i];
        // Font units to px, y flipped; the baseline sits at `ascent` below the top.
        const transform = `translate(${(x + position.xOffset * unit).toFixed(3)} ${(PADDING + font.ascent * unit).toFixed(3)}) scale(${unit} ${-unit})`;
        d += `<path transform="${transform}" d="${glyph.path.toSVG()}"/>`;
        x += position.xAdvance * unit + LETTER_SPACING;
    });
    paths.push(`<g fill="${color}">${d}</g>`);
}

const width = Math.ceil(x + PADDING);
const height = Math.ceil((font.ascent - font.descent) * unit + PADDING * 2);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="CosplayResources">${paths.join('')}</svg>\n`;

writeFileSync(join(root, 'public/email-logo.svg'), svg);
await sharp(Buffer.from(svg), {density: 72 * SCALE}).png({compressionLevel: 9}).toFile(join(root, 'public/email-logo.png'));
console.log(`public/email-logo.svg + .png written. Show the PNG at DISPLAY_WIDTH=${width} DISPLAY_HEIGHT=${height}`);
