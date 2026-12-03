import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_AGENTS,
  SKILLS_CLI,
  checkNodeVersion,
  groupBySource,
  installArgs,
  npxInvocation,
  parseManifest,
  parseOptions,
} from '../setup.mjs';

const SHA = '0f3c2a1d9e8b7c6a5f4e3d2c1b0a9f8e7d6c5b4a';
const PIN = `acme/tools#${SHA}`;

test('parses and de-duplicates manifest entries', () => {
  assert.deepEqual(
    parseManifest(`# source|skill\n${PIN}|lint\n${PIN}|lint\n${PIN}|verify\nacme/other#${SHA}|format\n`),
    [
      { source: PIN, skill: 'lint' },
      { source: PIN, skill: 'verify' },
      { source: `acme/other#${SHA}`, skill: 'format' },
    ],
  );
});

test('rejects sources that are not pinned to a full commit ID', () => {
  for (const source of ['acme/tools', 'acme/tools#main', 'acme/tools#0f3c2a1', `acme/tools#${SHA}0`, `acme/tools#${SHA.toUpperCase()}`, `acme/tools@${SHA}`, `https://github.com/acme/tools.git#${SHA}`, `./tools#${SHA}`, `../tools#${SHA}`, `/tmp/tools#${SHA}`]) {
    assert.throws(() => parseManifest(`${source}|lint\n`), /Invalid source/, source);
  }
});

test('requires Node.js 22.20 or later', () => {
  for (const version of ['22.20.0', '22.21.1', '24.0.0', '30.1.2']) assert.doesNotThrow(() => checkNodeVersion(version), version);
  for (const version of ['20.19.2', '22.19.9', '18.0.0']) assert.throws(() => checkNodeVersion(version), /Node\.js 22\.20\.0 or later/, version);
  for (const version of ['22.20.0-rc.1', '23.0.0-nightly20260101']) assert.throws(() => checkNodeVersion(version), /prerelease build/, version);
});

test('rejects malformed manifest entries', () => {
  assert.throws(() => parseManifest('acme/tools|lint|ignored\n'), /Invalid skill entry/);
});

test('rejects manifest values that the CLI or cmd.exe would misread', () => {
  const cases = [
    ['-g|lint', /Invalid source/],
    [`https://example.com/x?a=1&calc#${SHA}|lint`, /Invalid source/],
    [`${PIN}|lint&calc`, /Invalid skill name/],
    [`${PIN}|--global`, /Invalid skill name/],
    [`${PIN}|%PATH%`, /Invalid skill name/],
    [`acme tools#${SHA}|lint`, /Invalid source/],
  ];
  for (const [line, message] of cases) assert.throws(() => parseManifest(`${line}\n`), message, line);
});

test('rejects agent names with shell characters', () => {
  assert.throws(() => parseOptions(['--agent', 'codex&calc']), /Invalid agent name/);
});

test('groups skills into one CLI call per source', () => {
  assert.deepEqual(
    [...groupBySource([
      { source: 'acme/tools', skill: 'lint' },
      { source: 'obra/tools', skill: 'verify' },
      { source: 'acme/tools', skill: 'format' },
    ])],
    [
      ['acme/tools', ['lint', 'format']],
      ['obra/tools', ['verify']],
    ],
  );
});

test('uses the default agents unless --agent is given', () => {
  assert.deepEqual(parseOptions([]), { agents: DEFAULT_AGENTS });
  assert.deepEqual(parseOptions(['--agent', 'codex', '-a', 'pi']), { agents: ['codex', 'pi'] });
});

test('accepts the old --global flag and rejects unknown options', () => {
  assert.deepEqual(parseOptions(['--global', '-a', 'codex']), { agents: ['codex'] });
  assert.throws(() => parseOptions(['--project']), /Unknown option: --project/);
  assert.throws(() => parseOptions(['--agent']), /requires an agent name/);
});

test('builds global, non-interactive Skills CLI arguments', () => {
  assert.deepEqual(
    installArgs('acme/tools', ['lint', 'format']),
    ['add', 'acme/tools', '--skill', 'lint', '--skill', 'format', '--global', '--yes', '--agent', 'claude-code', '--agent', 'codex'],
  );
  assert.deepEqual(
    installArgs('acme/tools', ['lint'], { agents: ['pi'] }),
    ['add', 'acme/tools', '--skill', 'lint', '--global', '--yes', '--agent', 'pi'],
  );
});

test('pins the Skills CLI version', () => {
  assert.match(SKILLS_CLI, /^skills@\d+\.\d+\.\d+$/);
});

test('uses cmd.exe for the Windows npx shim', () => {
  assert.deepEqual(
    npxInvocation(['--version'], 'win32'),
    { command: 'cmd.exe', args: ['/d', '/s', '/c', 'npx.cmd', '--version'] },
  );
});
