---
name: commit
description: >
  Create git commits that follow this repository's commit convention.
  Use when: the user asks to commit, write a commit message, split changes
  into commits, or says "コミットして".
---

# Commit

## Message Format

```
<type>: <subject>
```

The subject is a **single line**. The only content allowed after it is the
`Co-Authored-By:` trailer (separated by a blank line).

| Rule                                                                 |
| -------------------------------------------------------------------- |
| No scope (`feat(x):` is NG)                                          |
| No body text                                                         |
| No issue refs (`#12`, `fixes`)                                       |
| Subject 5–128 characters                                             |
| Subject must not start with an uppercase letter (`Claude…` is NG; write `claude…` or start with Japanese) |

## Types

Pick exactly one. If a change spans several types, split it into multiple commits.

| type       | Use for                                                                 |
| ---------- | ----------------------------------------------------------------------- |
| `feat`     | New feature (機能追加)                                                  |
| `fix`      | Bug fix (バグの修正)                                                    |
| `docs`     | Documentation only (ドキュメントのみの変更)                             |
| `style`    | Formatting only, no behavior change (見た目だけの変更)                  |
| `refactor` | Code change that is neither a fix nor a feature                         |
| `test`     | Add or fix tests                                                        |
| `chore`    | Build process, tooling, libraries, config (補助ツールやライブラリの変更) |

Any other type (`perf`, `ci`, `build`, ...) is not used; map it to `chore` or `refactor`.

## Subject Style

- Write in **Japanese**, matching existing history.
- Describe what changed in one phrase, ending with a noun or `〜を修正` / `〜に変更` / `〜を追加`.
- No trailing period.
- Examples from history:
  - `chore: devcontainer追加`
  - `chore: claude関連ファイル追加`

## Procedure

1. **Inspect**: run `git status --short`, `git diff`, and `git diff --cached`. Check the current branch.
   - If on `master`, stop and ask the user before committing (suggest creating a branch).
2. **Group**: classify changes by type. If they span multiple types or unrelated topics, propose a split.
   - Do not stage files that look unrelated to the current task (e.g. unexpected deletions) without asking.
3. **Propose**: show the user, for each commit, the files to stage and the exact message. Wait for approval (per AGENTS.md).
4. **Stage**: `git add <explicit paths>`. Avoid `git add -A` / `git add .`.
5. **Commit**: pass the subject and the `Co-Authored-By:` trailer as separate `-m` options.
   - Never use `--no-verify`.
   - The guard hook (`.claude/hooks/guard.sh`) blocks any Bash command containing `.env`, `rm`, etc. — including inside the commit message. Reword the subject (e.g. `環境変数ファイル`) instead of bypassing it.
   - Run each commit as a separate command; piping `git commit` into `tail` hides failures.
6. **Report**: show `git log --oneline -n <count>` for the created commits.