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

// On Windows, npx runs through cmd.exe, which treats these characters as syntax.
const UNSAFE_CHARACTERS = /[\s&|<>^%!"'`()]/;
const SKILL_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function validateEntry(source, skill, rawLine) {
  if (source.startsWith('-') || UNSAFE_CHARACTERS.test(source)) {
    throw new Error(`Invalid source (leading "-", whitespace or shell characters): ${rawLine}`);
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
  let prune = false;

  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index];
    // Setup is always global; accept the old flag so existing commands keep working.
    if (option === '--global' || option === '-g') continue;
    if (option === '--prune') {
      prune = true;
      continue;
    }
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

  return { agents: agents.length ? agents : DEFAULT_AGENTS, prune };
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

// Returns the global skills that the Skills CLI installed (they are in its lock file)
// and that skills.txt no longer lists. Skills installed by other means are kept.
export function pruneCandidates(installed, entries) {
  const wanted = new Set(entries.map(({ skill }) => skill));
  return installed
    .filter(({ status }) => status !== 'untracked')
    .filter(({ name, renamedFrom }) => !wanted.has(name) && !(renamedFrom && wanted.has(renamedFrom)))
    .map(({ name }) => name)
    .filter((name) => SKILL_NAME.test(name));
}

function runSkills(args, { capture = false } = {}) {
  const invocation = npxInvocation(['--yes', SKILLS_CLI, ...args]);
  const result = spawnSync(invocation.command, invocation.args, {
    stdio: capture ? ['inherit', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
    env: { ...process.env, DISABLE_TELEMETRY: '1' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
  return result.stdout;
}

function prune(entries) {
  const output = runSkills(['list', '--global', '--json'], { capture: true });
  if (process.exitCode) return;
  const names = pruneCandidates(JSON.parse(output.slice(output.indexOf('['))), entries);
  if (!names.length) {
    console.log('Prune: no skills to remove');
    return;
  }
  console.log(`Prune: removing ${names.join(', ')}`);
  runSkills(['remove', ...names, '--global', '--yes']);
}

function main() {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(
      `Usage: node setup.mjs [--agent <agent> ...] [--prune]\n` +
        `Installs skills globally. Default agents: ${DEFAULT_AGENTS.join(', ')}\n` +
        `--prune removes CLI-installed global skills that skills.txt no longer lists.`,
    );
    return;
  }

  const options = parseOptions(process.argv.slice(2));
  const entries = parseManifest(readFileSync(join(root, 'skills.txt'), 'utf8'));
  for (const [source, skills] of groupBySource(entries)) {
    console.log(`Installing from ${source}: ${skills.join(', ')}`);
    runSkills(installArgs(source, skills, options));
    if (process.exitCode) return;
  }
  if (options.prune) prune(entries);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(`Setup failed: ${error.message}`);
    process.exitCode = 1;
  }
}

