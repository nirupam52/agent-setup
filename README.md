# Coding Agent Setup

Install the same global skills for your coding agents on each computer.

## Before you start

Install Node.js 20 or later (includes `npx`), then edit [skills.txt](skills.txt) to list the skills you want:

```text
# source|skill
mattpocock/skills|tdd
mattpocock/skills#<commit-sha>|implement
```

Each non-comment line installs one skill. Add `#<commit-sha>` to a source to pin it, so every device gets the same version. Keep the manifest in Git so your devices use the same list. Duplicate lines are ignored.

## Install

Clone this repository, review `skills.txt`, then run:

```bash
node setup.mjs
```

Setup installs every skill globally, without prompts, for `claude-code` and `codex`. The `codex` install goes to `~/.agents/skills`, which other agents such as Pi and OMP also read.

> **Migration note:** Before this change, `node setup.mjs` installed skills in the current project, supported PromptScript, and the Skills CLI could prompt for agents and scope. Now it always installs globally, without prompts, for Claude Code and Codex. PromptScript has no global skills folder, so setup no longer supports it. Skills that the old default installed in a project stay there. Remove them in that project with `npx skills remove <skill>`.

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

## Remove a skill

Setup does not remove skills that you delete from `skills.txt`. Remove each one by name with the Skills CLI:

```bash
npx --yes skills@1.9.1 remove <skill> --global --yes
```

This removes the skill for every agent that has it. Codex, Pi and OMP share `~/.agents/skills`. If you limit the removal with `--agent claude-code --agent codex`, the shared copy stays while Pi is installed, so Codex keeps the skill.
