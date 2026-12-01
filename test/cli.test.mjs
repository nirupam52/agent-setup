// Runs setup.mjs as a real command. A stub npx on PATH records each call,
// so the real launcher (npx, or cmd.exe + npx.cmd on Windows) and argument handling are checked.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { DEFAULT_AGENTS, SKILLS_CLI, groupBySource, installArgs, parseManifest } from '../setup.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const groups = [...groupBySource(parseManifest(readFileSync(join(root, 'skills.txt'), 'utf8')))];

const STUB = `
import { appendFileSync } from 'node:fs';
const args = process.argv.slice(2);
appendFileSync(process.env.STUB_LOG, JSON.stringify(args) + '\\n');
if (process.env.STUB_FAIL_SOURCE && args.includes(process.env.STUB_FAIL_SOURCE)) process.exit(3);
`;

function runSetup(args, { failSource } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'setup-test-'));
  try {
    const log = join(dir, 'calls.log');
    writeFileSync(log, '');
    writeFileSync(join(dir, 'stub.mjs'), STUB);
    if (process.platform === 'win32') {
      writeFileSync(join(dir, 'npx.cmd'), '@"%STUB_NODE%" "%STUB_JS%" %*\r\n');
    } else {
      writeFileSync(join(dir, 'npx'), '#!/bin/sh\nexec "$STUB_NODE" "$STUB_JS" "$@"\n');
      chmodSync(join(dir, 'npx'), 0o755);
    }

    const env = { STUB_LOG: log, STUB_NODE: process.execPath, STUB_JS: join(dir, 'stub.mjs') };
    for (const [key, value] of Object.entries(process.env)) {
      env[key] = /^path$/i.test(key) ? `${dir}${delimiter}${value}` : value;
    }
    if (failSource) env.STUB_FAIL_SOURCE = failSource;

    const result = spawnSync(process.execPath, [join(root, 'setup.mjs'), ...args], { env, encoding: 'utf8' });
    const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
    return { status: result.status, stderr: result.stderr, calls };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('installs each manifest source once with the pinned CLI and default agents', () => {
  const { status, calls } = runSetup([]);
  assert.equal(status, 0);
  assert.deepEqual(
    calls,
    groups.map(([source, skills]) => ['--yes', SKILLS_CLI, ...installArgs(source, skills, { agents: DEFAULT_AGENTS })]),
  );
});

test('passes --agent values to every install call', () => {
  const { status, calls } = runSetup(['--agent', 'pi']);
  assert.equal(status, 0);
  assert.equal(calls.length, groups.length);
  for (const call of calls) assert.deepEqual(call.slice(-4), ['--global', '--yes', '--agent', 'pi']);
});

test('stops after the first failed install and returns its exit code', () => {
  assert.ok(groups.length >= 2, 'skills.txt needs at least two sources for this test');
  const { status, calls } = runSetup([], { failSource: groups[1][0] });
  assert.equal(status, 3);
  assert.equal(calls.length, 2);
});

test('rejects an unknown option before any install', () => {
  const { status, stderr, calls } = runSetup(['--project']);
  assert.equal(status, 1);
  assert.match(stderr, /Unknown option: --project/);
  assert.deepEqual(calls, []);
});
