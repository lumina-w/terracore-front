# AGENTS.md: terracore-front

Instructions for any AI coding agent working in this repository.

## Lúmina W agent standard (mandatory)

Every agent (Claude Code, Codex, Cursor, Copilot or any other), on anyone's
machine or in CI, follows [`.agents/agent-standard.md`](.agents/agent-standard.md):
the Lúmina W agent standard (branches, commits, verification, collision
checks, PRs, merge limits, docs, developing inside the container). It is a
byte-for-byte copy of `docs/agent-standard.md` in
`lumina-w/engineering-standards` (`v0.19.4`): never edit it here; change it
there and recopy it. This file and `CLAUDE.md` add only what is specific to
this repo and win where they overlap.

## This repository

Commands, architecture and constraints are in [`CLAUDE.md`](CLAUDE.md), which
every agent reads as well. The git flow is in
[`.claude/shared-git-flow.md`](.claude/shared-git-flow.md).
