#!/usr/bin/env node
/**
 * Runs the unit tests of the featured-resize Lambda (backend/featured-resize/src/*.test.ts) with the built-in
 * `node --test` runner. Node 20 cannot run TypeScript, so esbuild (a devDependency) bundles each test file first.
 * sharp and the AWS SDK stay external and resolve from node_modules. No extra test dependency.
 */
import {build} from 'esbuild';
import {existsSync, readdirSync, rmSync, statSync} from 'fs';
import {spawnSync} from 'child_process';
import {dirname, join, relative} from 'path';
import {fileURLToPath} from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = join(root, 'backend', 'featured-resize', 'src');
const outDir = join(root, 'node_modules', '.cache', 'lambda-tests');

function findTests(dir, found = []) {
    for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name === 'layers') continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) findTests(full, found);
        else if (name.endsWith('.test.ts')) found.push(full);
    }
    return found;
}

if (!existsSync(join(root, 'node_modules', 'sharp'))) {
    console.error('[test:lambda] sharp is not installed: run `npm install` first.');
    process.exit(1);
}

// Optional filter: `npm run test:lambda -- soft-delete` runs only test files whose path contains the text.
const filter = process.argv[2];
const entries = findTests(sourceDir).filter(file => !filter || file.includes(filter));
if (entries.length === 0) {
    console.error('[test:lambda] No *.test.ts files found under backend/featured-resize/src.');
    process.exit(1);
}

rmSync(outDir, {recursive: true, force: true});
await build({
    entryPoints: entries,
    outdir: outDir,
    outbase: sourceDir,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outExtension: {'.js': '.mjs'},
    external: ['sharp', '@aws-sdk/*', '@sentry/*'],
    logLevel: 'warning',
});

const compiled = entries.map(entry => join(outDir, relative(sourceDir, entry)).replace(/\.ts$/, '.mjs'));
const res = spawnSync(process.execPath, ['--test', '--test-reporter=spec', ...compiled], {stdio: 'inherit', cwd: root});
process.exit(res.status ?? 1);
