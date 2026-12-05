#!/usr/bin/env node
/**
 * Builds the sharp Lambda layer (linux / arm64 / glibc) into amplify/modules/generic/layers/sharp/nodejs/node_modules.
 *
 * Why: `defineFunction` cannot bundle sharp's native binaries, so the resize Lambda loads sharp from a layer
 * (same approach as the chromium layer). The handler imports it from /opt/nodejs/node_modules/sharp/lib/index.js.
 *
 * Runs automatically via `npm run postinstall` (after the chromium download) or manually: `npm run build-sharp-layer`.
 * Idempotent: skipped when the version stamp matches and the native packages are present.
 * Cross-installs with `npm install --os=linux --cpu=arm64 --libc=glibc`, so it works from macOS/Windows/CI alike.
 * Requires network access (npm registry) and npm >= 10.
 */
import {cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'fs';
import {spawnSync} from 'child_process';
import {tmpdir} from 'os';
import {dirname, join} from 'path';
import {fileURLToPath} from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SHARP_VERSION = '0.34.5';
// Bump when the build recipe changes (flags, target) so existing layers are rebuilt.
const RECIPE = 'linux-arm64-glibc-v1';
const STAMP = `sharp@${SHARP_VERSION} ${RECIPE}`;

const LAYER_DIR = join(__dirname, '..', 'amplify', 'modules', 'generic', 'layers', 'sharp');
const NODE_MODULES = join(LAYER_DIR, 'nodejs', 'node_modules');
const STAMP_FILE = join(LAYER_DIR, '.version');

const REQUIRED = [
    join('sharp', 'lib', 'index.js'),
    join('@img', 'sharp-linux-arm64', 'lib', 'sharp-linux-arm64.node'),
];

function log(msg) {
    console.log(`[sharp-layer] ${msg}`);
}

function fail(msg) {
    console.error(`[sharp-layer] ${msg}`);
    process.exit(1);
}

/** Recursively collects symlinks (a layer zip must not contain any) and files matching a predicate. */
function walk(dir, found = {symlinks: [], files: []}) {
    for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        const st = lstatSync(full);
        if (st.isSymbolicLink()) found.symlinks.push(full);
        else if (st.isDirectory()) walk(full, found);
        else found.files.push(full);
    }
    return found;
}

/** Throws a descriptive error when the layer content is not what the Lambda needs. */
function assertLayer(nodeModules) {
    for (const rel of REQUIRED) {
        if (!existsSync(join(nodeModules, rel))) throw new Error(`missing ${rel}`);
    }
    const imgDir = join(nodeModules, '@img');
    const libvips = readdirSync(imgDir).filter(n => n.startsWith('sharp-libvips-linux-arm64'));
    if (libvips.length === 0) throw new Error('missing @img/sharp-libvips-linux-arm64');
    const {symlinks, files} = walk(nodeModules);
    if (symlinks.length) throw new Error(`layer contains symlinks: ${symlinks.slice(0, 3).join(', ')}`);
    const hasVips = files.some(f => /libvips-cpp\.so/.test(f));
    if (!hasVips) throw new Error('libvips-cpp.so not found in layer');
    // The macOS/other-OS binaries must not leak into the layer (wrong platform, wasted bytes).
    const foreign = readdirSync(imgDir).filter(n => /^sharp(-libvips)?-(darwin|win32|linuxmusl|linux-x64|linux-arm$|linux-s390x|linux-ppc64|linux-riscv)/.test(n));
    if (foreign.length) throw new Error(`unexpected platform packages in layer: ${foreign.join(', ')}`);
}

function isUpToDate() {
    if (!existsSync(STAMP_FILE)) return false;
    if (readFileSync(STAMP_FILE, 'utf8').trim() !== STAMP) return false;
    try {
        assertLayer(NODE_MODULES);
        return true;
    } catch {
        return false;
    }
}

if (isUpToDate()) {
    log(`Up to date (${STAMP}): ${LAYER_DIR}`);
    process.exit(0);
}

const work = mkdtempSync(join(tmpdir(), 'sharp-layer-'));
try {
    writeFileSync(join(work, 'package.json'), JSON.stringify({
        name: 'sharp-layer',
        private: true,
        version: '1.0.0',
        dependencies: {sharp: SHARP_VERSION},
    }, null, 2));

    log(`Installing ${STAMP} into a temp dir...`);
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const res = spawnSync(npm, [
        'install',
        '--omit=dev',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--no-package-lock',
        '--os=linux',
        '--cpu=arm64',
        '--libc=glibc',
    ], {cwd: work, stdio: 'inherit', env: {...process.env, npm_config_loglevel: 'error'}});
    if (res.status !== 0) fail(`npm install failed (exit ${res.status}). Needs npm >= 10 and network access.`);

    const installed = join(work, 'node_modules');

    // npm leaves .bin symlinks behind; drop them (and any other metadata we do not need).
    rmSync(join(installed, '.bin'), {recursive: true, force: true});
    rmSync(join(installed, '.package-lock.json'), {force: true});

    try {
        assertLayer(installed);
    } catch (err) {
        fail(`Installed packages are not a valid linux/arm64 layer: ${err.message}`);
    }

    rmSync(LAYER_DIR, {recursive: true, force: true});
    mkdirSync(dirname(NODE_MODULES), {recursive: true});
    cpSync(installed, NODE_MODULES, {recursive: true, dereference: true, verbatimSymlinks: false});

    try {
        assertLayer(NODE_MODULES);
    } catch (err) {
        rmSync(LAYER_DIR, {recursive: true, force: true});
        fail(`Layer verification failed after copy: ${err.message}`);
    }

    writeFileSync(STAMP_FILE, `${STAMP}\n`);
    log(`Built ${STAMP} -> ${NODE_MODULES}`);
} finally {
    rmSync(work, {recursive: true, force: true});
}
