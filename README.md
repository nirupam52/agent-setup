# Coding Agent Setup

Install the same global skills for your coding agents on each computer.

## Before you start

Install Node.js (includes `npx`), then edit [skills.txt](skills.txt) to list the skills you want:

```text
# source|skill
mattpocock/skills|tdd
```

Each non-comment line installs one skill. Keep the manifest in Git so your devices use the same list. Duplicate lines are ignored.

## Install

Clone this repository, review `skills.txt`, then run:

```bash
node setup.mjs
```

Setup installs every skill globally, without prompts, for `claude-code` and `codex`. The `codex` install goes to `~/.agents/skills`, which other agents such as Pi and OMP also read.

To select other agents, repeat `--agent`. This replaces the default list:

```bash
node setup.mjs --agent claude-code --agent cursor
```

## Update another device

```bash
git pull
node setup.mjs
```

Setup installs the latest source version and disables Skills CLI telemetry for its own commands. It uses a pinned Skills CLI version (`SKILLS_CLI` in `setup.mjs`). It does not edit global instruction files.

To also remove global skills that you deleted from `skills.txt`, run:

```bash
node setup.mjs --prune
```

Prune removes only skills that the Skills CLI installed (skills in its global lock file). It keeps skills that you installed by other means.
