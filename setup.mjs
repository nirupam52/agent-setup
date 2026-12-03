#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));

// Update this version on purpose, in its own pull request.
export const SKILLS_CLI = 'skills@1.9.1';
// codex installs to ~/.agents/skills, which other agents such as Pi and OMP also read.
export const DEFAULT_AGENTS = ['claude-code', 'codex'];
// skills@1.9.1 declares engines.node >=22.20.0.
const MIN_NODE = [22, 20, 0];

export function checkNodeVersion(version = process.versions.node) {
  // The CLI's engine range excludes prerelease builds, so only release versions pass.
  const found = /^(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number);
  if (!found) throw new Error(`Node.js ${MIN_NODE.join('.')} or later is required (found ${version}, a prerelease build). Install a Node.js 22 release.`);
  for (let index = 0; index < MIN_NODE.length; index += 1) {
    if (found[index] > MIN_NODE[index]) return;
    if (found[index] < MIN_NODE[index]) {
      throw new Error(`Node.js ${MIN_NODE.join('.')} or later is required (found ${version}). Install Node.js 22 or later.`);
    }
  }
}

// On Windows, npx runs through cmd.exe, which treats these characters as syntax.
const UNSAFE_CHARACTERS = /[\s&|<>^%!"'`()]/;
const SKILL_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// Only GitHub "owner/repo" sources pinned to a full lowercase commit ID, so one commit has one spelling.
// The Skills CLI rejects short IDs.
const PINNED_SOURCE = /^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*#[0-9a-f]{40}$/;

function validateEntry(source, skill, rawLine) {
  if (source.startsWith('-') || UNSAFE_CHARACTERS.test(source)) {
    throw new Error(`Invalid source (leading "-", whitespace or shell characters): ${rawLine}`);
  }
  if (!PINNED_SOURCE.test(source)) {
    throw new Error(`Invalid source (use owner/repo#<full 40-character lowercase commit ID>): ${rawLine}`);
  }
  if (!SKILL_NAME.test(skill)) {
    throw new Error(`Invalid skill name (use letters, digits, ".", "_" and "-"): ${rawLine}`);
  }
}

export function parseManifest(text) {
  const seen = new Set();
  const entries = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('|').map((part) => part.trim());
    if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error(`Invalid skill entry: ${rawLine}`);
    const [source, skill] = parts;
    validateEntry(source, skill, rawLine);
    const key = `${source}|${skill}`;
    if (!seen.has(key)) entries.push({ source, skill });
    seen.add(key);
  }

  if (!entries.length) throw new Error('No skills defined in skills.txt');
  return entries;
}

export function groupBySource(entries) {
  const groups = new Map();
  for (const { source, skill } of entries) groups.set(source, [...(groups.get(source) ?? []), skill]);
  return groups;
}

export function parseOptions(argv) {
  const agents = [];

  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index];
    // Setup is always global; accept the old flag so existing commands keep working.
    if (option === '--global' || option === '-g') continue;
    if (option === '--agent' || option === '-a') {
      const agent = argv[index + 1];
      if (!agent || agent.startsWith('-')) throw new Error(`${option} requires an agent name`);
      if (!SKILL_NAME.test(agent)) throw new Error(`Invalid agent name: ${agent}`);
      agents.push(agent);
      index += 1;
      continue;
    }
    throw new Error(`Unknown option: ${option}`);
  }

  return { agents: agents.length ? agents : DEFAULT_AGENTS };
}

export function installArgs(source, skills, { agents = DEFAULT_AGENTS } = {}) {
  const args = ['add', source, ...skills.flatMap((skill) => ['--skill', skill]), '--global', '--yes'];
  for (const agent of agents) args.push('--agent', agent);
  return args;
}

export function npxInvocation(args, platform = process.platform) {
  if (platform === 'win32') return { command: 'cmd.exe', args: ['/d', '/s', '/c', 'npx.cmd', ...args] };
  return { command: 'npx', args };
}

function runSkills(args) {
  const invocation = npxInvocation(['--yes', SKILLS_CLI, ...args]);
  const result = spawnSync(invocation.command, invocation.args, { stdio: 'inherit', env: { ...process.env, DISABLE_TELEMETRY: '1' } });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}

function main() {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(`Usage: node setup.mjs [--agent <agent> ...]\nInstalls skills globally. Default agents: ${DEFAULT_AGENTS.join(', ')}`);
    return;
  }
  checkNodeVersion();

  const options = parseOptions(process.argv.slice(2));
  for (const [source, skills] of groupBySource(parseManifest(readFileSync(join(root, 'skills.txt'), 'utf8')))) {
    console.log(`Installing from ${source}: ${skills.join(', ')}`);
    runSkills(installArgs(source, skills, options));
    if (process.exitCode) return;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(`Setup failed: ${error.message}`);
    process.exitCode = 1;
  }
}

