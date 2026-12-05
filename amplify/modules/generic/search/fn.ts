import {execFileSync} from 'node:child_process';
import {cpSync, mkdirSync} from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {defineFunction} from '@aws-amplify/backend';
import {DockerImage, Duration} from 'aws-cdk-lib';
import {Architecture, Code, Function as LambdaFunction, Runtime} from 'aws-cdk-lib/aws-lambda';

const functionDir = path.dirname(fileURLToPath(import.meta.url));
// The Python source (handler, search_core, tests) lives in src/; requirements and this file stay at the top.
const sourceDir = path.join(functionDir, 'src');

// Keep in step with `python-version` in .github/workflows/search-lambda.yml.
const PYTHON_VERSION = '3.13';
const PLATFORM = 'manylinux2014_aarch64'; // arm64: cheaper per GB-second, tantivy ships a wheel for it

/**
 * Builds the deployment package WITHOUT Docker (Amplify Hosting's build has none): installs the pinned requirements
 * as wheels for the Lambda's platform (so it works from a Mac or the Linux build image alike) and copies the code.
 * Needs `python3` with pip on the machine that deploys.
 */
function tryBundle(outputDir: string): boolean {
    try {
        execFileSync('python3', [
            '-m', 'pip', 'install', '--quiet', '--no-compile',
            '--requirement', path.join(functionDir, 'requirements.txt'),
            '--target', outputDir,
            '--platform', PLATFORM,
            '--python-version', PYTHON_VERSION,
            '--implementation', 'cp',
            '--only-binary=:all:',
        ], {stdio: 'inherit'});
    }
    catch (error) {
        throw new Error(
            'Bundling the search Lambda needs `python3` with pip (it installs tantivy as a wheel for Linux arm64). ' +
            `Original error: ${error instanceof Error ? error.message : String(error)}`,
        );
    }
    mkdirSync(outputDir, {recursive: true});
    cpSync(path.join(sourceDir, 'handler.py'), path.join(outputDir, 'handler.py'));
    cpSync(path.join(sourceDir, 'search_core'), path.join(outputDir, 'search_core'), {
        recursive: true,
        filter: (source) => !source.includes('__pycache__'),
    });
    return true;
}

/** Backs the `search` query. Python + tantivy: see brainstorms/2026-12-03-global-search.md. */
export const searchFn = defineFunction(
    (scope) => new LambdaFunction(scope, 'search', {
        runtime: Runtime.PYTHON_3_13,
        architecture: Architecture.ARM_64,
        handler: 'handler.handler',
        memorySize: 512,
        timeout: Duration.seconds(15),
        code: Code.fromAsset(functionDir, {
            // Tests and dev files must neither end up in the package nor change its hash.
            exclude: ['src/tests', '**/__pycache__', '.pytest_cache', 'pytest.ini', 'requirements-dev.txt', '*.ts', '*.md', '**/*.pyc'],
            bundling: {
                image: DockerImage.fromRegistry('dummy'), // never pulled: tryBundle always handles it
                local: {tryBundle},
            },
        }),
    }),
    {resourceGroupName: 'data'},
);
