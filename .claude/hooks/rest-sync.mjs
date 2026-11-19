#!/usr/bin/env node
// Keeps the Quarkus/CDK rewrite branch in step with main.
//
//   node .claude/hooks/rest-sync.mjs mark    PostToolUse hook: remembers edits that need porting
//   node .claude/hooks/rest-sync.mjs stop    Stop hook: reminds Claude once per turn to port them
//   node .claude/hooks/rest-sync.mjs status  CLI (`just rest-sync-status`): main commits not yet on the branch
//
// Hooks are no-ops on the rewrite branch itself and never fail the session.

import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';

// Single place to change when the rewrite branch is renamed.
export const REST_BRANCH = 'claude/quarkus-cdk-rewrite-6c1de5';

// Changes here are Amplify/GraphQL-specific and must be ported by hand, not just merged.
const PORT_PATHS = [
    /^amplify\//,
    /^src\/composables\/(useData|useProfileCache|useGroupCache|useAuditLog)\.ts$/,
    /^src\/testing\/e2e-mock\//,
];
const PORT_CONTENT = /client\.(models|queries|mutations)\.|useData\(|from ['"]aws-amplify\/(data|storage)['"]/;

const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const flagFile = join(projectDir, '.claude', '.rest-sync-pending');

const git = (...args) => execFileSync('git', args, {cwd: projectDir, encoding: 'utf8'}).trim();
const currentBranch = () => {
    try {
        return git('rev-parse', '--abbrev-ref', 'HEAD');
    } catch {
        return '';
    }
};
const needsPorting = (path, content = '') =>
    PORT_PATHS.some(re => re.test(path)) || (path.startsWith('src/') && PORT_CONTENT.test(content));

const readStdin = () => {
    try {
        return JSON.parse(readFileSync(0, 'utf8') || '{}');
    } catch {
        return {};
    }
};

function mark() {
    const input = readStdin();
    if (currentBranch() === REST_BRANCH) return;
    const filePath = input.tool_input?.file_path;
    if (!filePath) return;
    const rel = relative(projectDir, filePath).replaceAll('\\', '/');
    if (rel.startsWith('..') || rel.startsWith('.claude/')) return;
    const ti = input.tool_input;
    const content = [ti.content, ti.new_string, ...(ti.edits ?? []).map(e => e.new_string)].filter(Boolean).join('\n');
    if (!needsPorting(rel, content)) return;
    const pending = existsSync(flagFile) ? JSON.parse(readFileSync(flagFile, 'utf8')) : [];
    if (!pending.includes(rel)) pending.push(rel);
    writeFileSync(flagFile, JSON.stringify(pending));
}

function stop() {
    const input = readStdin();
    if (!existsSync(flagFile)) return;
    const pending = JSON.parse(readFileSync(flagFile, 'utf8'));
    rmSync(flagFile, {force: true});
    if (input.stop_hook_active || currentBranch() === REST_BRANCH) return;
    process.stdout.write(JSON.stringify({
        decision: 'block',
        reason:
            `This turn changed backend/data-layer files that the Quarkus/CDK rewrite branch (${REST_BRANCH}) ` +
            `replaces: ${pending.join(', ')}. Before finishing, tell the user in your closing message that this change ` +
            `must be ported, and that once it is committed on main they can ask you to run the rest-sync agent ` +
            `(or check with \`just rest-sync-status\`). If the user already asked you to port it, do that now with the ` +
            `rest-sync agent. Do not commit on main.`,
    }));
}

function status() {
    const worktree = git('worktree', 'list', '--porcelain')
        .split('\n\n')
        .find(block => block.includes(`branch refs/heads/${REST_BRANCH}`))
        ?.match(/^worktree (.+)$/m)?.[1];
    const log = git('log', '--reverse', '--format=%x00%h %s', '--name-only', `refs/heads/${REST_BRANCH}..main`);
    const commits = log.split('\0').filter(Boolean).map(chunk => {
        const [subject, ...files] = chunk.trim().split('\n').filter(Boolean);
        return {subject, port: files.some(f => needsPorting(f))};
    });
    console.log(`Rewrite branch: ${REST_BRANCH}`);
    console.log(`Worktree:       ${worktree ?? '(none checked out)'}`);
    if (!commits.length) {
        console.log('Up to date: every main commit is on the rewrite branch.');
    } else {
        console.log(`${commits.length} main commit(s) not yet on the rewrite branch (P = needs porting):`);
        for (const c of commits) console.log(`  ${c.port ? 'P' : ' '} ${c.subject}`);
    }
    const dirty = git('status', '--porcelain').split('\n').filter(Boolean).map(l => l.slice(3))
        .filter(f => needsPorting(f));
    if (dirty.length) console.log(`Uncommitted on main and needing a port once committed: ${dirty.join(', ')}`);
}

try {
    ({mark, stop, status})[process.argv[2]]?.();
} catch (err) {
    if (process.argv[2] === 'status') throw err;
    // Hooks must never break the session.
}
