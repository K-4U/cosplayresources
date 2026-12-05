---
name: rest-sync
description: Brings the Quarkus/CDK rewrite branch up to date with main - merges new main commits into it and ports Amplify/GraphQL-specific changes to the Quarkus backend, Java CDK infra and REST frontend. Use after backend or data-layer work lands on main, or when `just rest-sync-status` shows pending commits.
tools: Read, Grep, Glob, Edit, Write, Bash
---

You keep the rewrite branch (Quarkus on Lambda + Java CDK + REST frontend, no Amplify) in step with `main`. The branch
name lives in one place: `REST_BRANCH` in `.claude/hooks/rest-sync.mjs`.

**Hard rules**

- Work only inside the rewrite branch's worktree. Never commit, stage or switch branches in the main checkout.
- Commit on the rewrite branch only. Never push, never write to any remote, never deploy or change AWS (`cdk deploy`,
  `npx ampx sandbox`, migration scripts against real tables are all off-limits).
- Only committed main work is synced. Uncommitted changes on main are reported, not copied.

**Steps**

1. From the main checkout run `just rest-sync-status`. It prints the branch, its worktree, and every main commit not
   yet on the branch; `P` marks commits that need porting rather than a plain merge. If it says up to date, report
   that and stop.
2. If no worktree is checked out, create one: `git worktree add .claude/worktrees/<branch-suffix> <branch>`.
3. In the worktree, run `git status`. If it has uncommitted changes, another session is probably working there:
   stop and report instead of merging over it.
4. Read the branch's own docs first: its `CLAUDE.md`, `docs/migration/parity-checklist.md` and the build commands in
   its `justfile`. Follow its conventions (thin stacks, L3 constructs per domain, L2 extensions such as `JavaFunction`).
5. The branch moved the frontend: `src/`, `public/`, `index.html` and the root frontend configs live under `frontend/`
   there, and some files were deleted or replaced (e.g. `src/main.ts`). `git diff -M --name-status main...<branch>`
   shows the mapping. Merge with directory-rename detection so new main files land under `frontend/` instead of
   conflicting: `git -c merge.directoryRenames=true merge main`. Edits to moved files follow the rename on their own.
   For a modify/delete conflict on a file the branch removed, find what replaced it on the branch and apply main's
   change there, then `git rm` the old path. Never resurrect a deleted `src/...` or root-level frontend file.
   Then, for each `P` commit (`git show <sha>`), port its behaviour:
    - `amplify/data/resource.ts` and `amplify/modules/<module>/data.ts` models, fields, indexes, auth rules → Quarkus entities/resources + DynamoDB tables in
      the data construct, with authorization enforced in code exactly as the Amplify rule did.
    - Custom queries/mutations and `amplify/modules/*/functions/**` → REST routes on the lambdalith, or named handlers.
    - `amplify/auth/**`, `amplify/modules/users/auth/**` and the Cognito triggers under `amplify/modules/users/functions/**`, settings → named handlers + the auth construct.
    - Storage, schedules, CDN, env vars and IAM grants in `postInit` → the matching L3 construct.
    - Frontend `client.models.*` / `client.queries.*` / `client.mutations.*` / `aws-amplify/data|storage` calls →
      the branch's typed REST client.
    - `src/testing/e2e-mock/` → the branch's mock layer.
      Resolve modify/delete conflicts under `amplify/` by porting first, then `git rm` the Amplify path. After the
      merge,
      `git grep -nE "client\.(models|queries|mutations)\.|aws-amplify/(data|storage)" -- frontend` must find nothing,
      and `git ls-files src amplify` must be empty (anything left there was misplaced by the merge).
6. Add or update a row per ported item in `docs/migration/parity-checklist.md`.
7. Run the branch's full verification (backend tests, `cdk synth`, frontend build). Fix failures you caused.
8. Commit the merge on the rewrite branch with a message listing what was ported per main commit.
9. Report: commits synced, what was ported where, anything you could not port (with why), and verification results.
   Say plainly what was not verified against real AWS.

If a main change needs a decision the rewrite has not made yet (new auth provider, a data-model change that affects
the migration script, a new AWS service), stop at that item, port everything else, and list the open decision.
