#!/usr/bin/env node
/**
 * Builds the deployment package of the search Lambda (Python 3.13, arm64) into backend/search/dist: the pinned
 * requirements as wheels for the Lambda's platform plus the code (handler.py, search_core/). No Docker: pip downloads
 * the Linux arm64 wheels (tantivy ships one), so it works from a Mac or a Linux CI image alike.
 *
 * Run by the Search construct while synthesizing (see infra .../constructs/Search.java), or manually:
 *   node scripts/build-search-package.mjs
 * Needs python3 with pip and network access to PyPI. Keep PYTHON_VERSION in step with the construct's runtime.
 */
import {cpSync, mkdirSync, rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const PYTHON_VERSION = '3.13';
const PLATFORM = 'manylinux2014_aarch64'; // arm64: cheaper per GB-second, and tantivy has a wheel for it

const sourceDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'backend', 'search');
const outputDir = join(sourceDir, 'dist');

rmSync(outputDir, {recursive: true, force: true});
mkdirSync(outputDir, {recursive: true});

const pip = spawnSync('python3', [
    '-m', 'pip', 'install', '--quiet', '--no-compile',
    '--requirement', join(sourceDir, 'requirements.txt'),
    '--target', outputDir,
    '--platform', PLATFORM,
    '--python-version', PYTHON_VERSION,
    '--implementation', 'cp',
    '--only-binary=:all:',
], {stdio: ['ignore', 'inherit', 'inherit']});
if (pip.status !== 0) {
    console.error('Bundling the search Lambda needs python3 with pip (it installs tantivy as a wheel for Linux arm64).');
    process.exit(pip.status ?? 1);
}

cpSync(join(sourceDir, 'handler.py'), join(outputDir, 'handler.py'));
cpSync(join(sourceDir, 'search_core'), join(outputDir, 'search_core'), {
    recursive: true,
    filter: (source) => !source.includes('__pycache__'),
});
console.error(`[search-package] built ${outputDir}`);
