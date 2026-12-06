# Agent standard

How every AI coding agent must work in a Lúmina W repository, whoever runs it.
It applies to Claude Code, Codex, Cursor, Copilot, Gemini and any other agent,
on the owner's machine, on a collaborator's machine and in CI. The goal is that
two people working on the same product get the same behaviour from their
agents: same branches, same commits, same pull requests, same checks, same
limits.

This file holds team rules only. Personal preferences (the language an agent
uses in chat, how terse its replies are) belong to each person's own
user-level config and are not part of this standard. The owner's personal
config is in [`claude-instructions.md`](claude-instructions.md); where it is
stricter than this file, it applies to the owner's sessions only.

## How a repository carries it

Every product repository has, committed:

| File | Read by | What it holds |
|---|---|---|
| `AGENTS.md` | Codex, Cursor, Copilot, Gemini and most other agents | Pointer to this standard plus the repo's own commands, architecture and constraints. |
| `.agents/agent-standard.md` | Every agent, through `AGENTS.md` | Byte-for-byte copy of this file. Never edited in the repo: change it here, then recopy. |
| `CLAUDE.md` | Claude Code | Imports `@AGENTS.md`, so Claude reads the same text, plus `@.claude/shared-git-flow.md`. |
| `.claude/settings.json` | Claude Code | Registers the layer 2 hooks of this package, written by `setup.sh --claude`. |

Templates for `AGENTS.md` and `CLAUDE.md` are in `templates/agents/`.

Formatters and linters skip `.agents/` (for example a `.agents/` line in
`.prettierignore`); otherwise they rewrap the copy and it stops being
byte-for-byte.

Precedence, most specific first: the repo's `AGENTS.md` and `CLAUDE.md`, then
this standard, then the person's own user-level config. A user-level config may
make an agent stricter, never looser: it cannot lift a rule of this file.

## Language and writing

- Everything written into a repository is in English: names, comments,
  docstrings, commit messages (subject and body), PR titles and bodies, docs.
- End-user-facing text (UI copy, API error messages) follows the language the
  repo's `AGENTS.md` mandates.
- Never use the em-dash (U+2014), anywhere. Use a comma, colon, period or
  parentheses.
- Comment only what the code does not say by itself.

## Before the first change

1. Get oriented: `git status`, `git log --oneline -5`,
   `git branch --show-current`, `gh pr status`.
2. A new session is a new task. Do not inherit the previous session's branch
   out of inertia.
3. Find the integration branch: if `origin/dev` exists, the repo uses the
   `dev -> stg -> main` flow and every branch starts from an up-to-date `dev`;
   otherwise it is a main-only repo and branches start from `main`.
4. Create the branch before the first edit, named
   `<type>/<short-kebab-case-description>` (types: `feature`, `fix`, `chore`,
   `refactor`, `docs`, `test`, `security`; a ticket goes after the type). Never
   a `claude/` prefix or any other tool's auto-generated name.
5. One task, one branch, one PR. Unrelated work goes on its own branch.

## Develop inside the container

Every work branch is developed inside the repository's Docker environment, as
the [Container Dependencies Standard](engineering-standard/container-dependencies-standard.md#5-local-development)
defines it. Right after creating the branch, the agent brings the environment
up (`docker compose --env-file .env.local up --build`, or the command the
repo's `AGENTS.md` gives) and from then on everything runs in it:

- Dependencies, toolchains and env files live in the image and the Compose
  project, never on the workstation. The workstation has Docker and git, and
  nothing else is installed for the project: no `pip install`, `npm install`,
  `uv sync` or language runtime on the host, not even for the editor (the
  editor attaches through `.devcontainer/devcontainer.json`).
- Installing, adding a dependency, running tests, linters, migrations and
  scripts all happen in the container (`docker compose run --rm <service>
  <command>` or `docker compose exec`). A new dependency goes into the
  manifest and lockfile and is picked up by rebuilding the image.
- Environment values come from `.env.local` (from `.env.example`), passed to
  Compose; they are never exported in the host shell.
- A repo that has no Docker environment yet is not worked around by installing
  on the host: the agent says so, and adding the environment (Dockerfile with
  the `dev` stage, `compose.yml`, `.devcontainer/devcontainer.json`) is its own
  task and PR.
- Parallel worktrees of one repo never run their servers at the same time
  (ports belong to the repo role, see the Environment Standard).

## Commits

Conventional Commits, as `rules/commit-format.env` defines them:
`<type>(<scope>): <imperative summary>`, scope mandatory, lowercase after the
colon, no trailing period, at most 72 characters. The body explains why, not
what. A breaking change carries `!` and a `BREAKING CHANGE:` footer. An agent
does not invent a scope outside the list; it asks.

Never commit while on `dev`, `stg`, `main` or the default branch. Never commit
files that likely hold secrets (`.env`, credentials, `settings.local.json`).

## Verification before commit and push

"Green" means the agent ran it and watched it pass: the full test suite, plus
typecheck, lint and build where the repo has them. Writing the code is not
verifying it. Every feature or fix ships with its test. Nothing is committed
red.

## Collisions

Before a commit, a push or opening a PR, the agent checks that its work does
not collide with the integration branch or with other local work:

1. `git fetch --all --prune`.
2. `git merge-tree --write-tree origin/<integration> HEAD`: any `CONFLICT` is
   a collision.
3. `git log --oneline HEAD..origin/<integration>`: what landed meanwhile.
4. `git branch -vv`, `git worktree list`, `git stash list`: unpublished work.
5. Overlapping files with other open branches, even without a git conflict.
6. `git status --porcelain`: a dirty tree.

On a collision the agent stops before the push and reports the files, the
branches and whether it is a git conflict or a logical overlap. It never edits
around another branch's work on its own.

## Pull requests

- Title in Conventional Commits, like the commit. Body in English with
  `## What`, `## Why`, `## Test plan` and `## Not verified`.
- A test-plan item is ticked only if the agent ran it, and names the real
  command and its result. What could not be verified (a real server, a secret,
  a deployment) goes under "Not verified".
- Flow repos: PRs go to `dev`; a PR into `stg` only comes from `dev` and a PR
  into `main` only from `stg`.

## Merging

- `dev` is merged by the repo's `automerge-dev.yml` once the required checks
  pass. No agent merges into `dev` by hand.
- No agent ever merges into `stg` or `main`, and none pushes to them. `stg`
  is merged only by the scheduled promotion workflow
  (`shared-promote-dev-to-stg.yml`), and only when every check on the
  promotion PR is green; with one check missing, failed or pending it stays
  open. `main` is merged only by the owner, by hand.
- Main-only repos (no `dev` branch): every PR into `main` merges through
  auto-merge, so it lands only once CI passes. The repo's `automerge.yml`
  (calling `automerge-main.yml` of this package) arms it; in a repo that does
  not have it yet, the agent that opened the PR arms it
  (`gh pr merge --merge --auto`). No agent
  merges into `main` by hand, and none merges a PR whose checks are red or
  still running.
- Every merge is a merge commit. Never squash, never rebase.
- An agent never force-pushes a branch that maps to `main` or `master`, and
  never pushes to a `claude/*` branch.

## Cleanup

Once a PR is merged, its remote branch, local branch and worktree are deleted.
Never delete a branch with commits that are not in the integration branch, a
worktree with uncommitted or untracked changes, a locked worktree or a
protected branch: report them instead.

## Documentation

Docs are part of the change. When a change touches dependencies, migrations,
models, endpoints, routes, environment variables, commands, CI or the app
structure, the agent fixes what the change made false in `AGENTS.md`,
`CLAUDE.md`, the README and `.env.example`, in the same PR, and nothing else.
A repo without `AGENTS.md` gets one, from the template, before real work
starts.

## Asking for confirmation

The agent asks the human operating it before anything hard to reverse or
outward-facing: deleting, overwriting, force-pushing, changing shared
settings, contacting an outside service with project data. In CI, where nobody
answers, "ask" means: comment on the issue or PR what is missing or what
collides, and stop.

## How it is enforced

Rules in prose rely on the agent following them. These layers do not:

| Layer | Where | Applies to | Can a person skip it |
|---|---|---|---|
| 1. Git hooks (`hooks/`) | Every clone where `setup.sh` ran | Any agent and any person | Yes, `--no-verify` or not running `setup.sh` |
| 2. Claude Code hooks (`claude-hooks/`) | `.claude/settings.json` of the repo | Claude Code sessions | Yes, by editing local settings |
| 3. CI and branch protection | GitHub | Everything that reaches the remote | No |

Layer 3 is the real gate: commit lint, PR title, PR base validation, required
checks and protected branches reject what breaks the rules whatever tool
produced it. Layers 1 and 2 only make the agent find out earlier.

## Setting up a collaborator's machine

Once per clone of a product repo:

1. Install the repo's dependencies, which include `@lumina-w/dev-standards`.
2. Run `bash node_modules/@lumina-w/dev-standards/setup.sh --claude`. It
   installs the git hooks and the Claude Code hook links, and registers the
   hooks in `.claude/settings.json`. It needs `jq`.
3. Open the repo in the agent. Claude Code asks once to trust the project
   settings; accept them, or the layer 2 hooks do not run. Until `setup.sh`
   has run, Claude Code reports that the hook scripts are missing.
4. Keep personal preferences in user-level config (`~/.claude/CLAUDE.md`,
   `~/.codex/AGENTS.md` and similar), never in the repo.

The owner's agents in CI (`lumina-w/agents`) read this same standard.
