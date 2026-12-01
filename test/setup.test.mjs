import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_AGENTS,
  SKILLS_CLI,
  groupBySource,
  installArgs,
  npxInvocation,
  parseManifest,
  parseOptions,
  pruneCandidates,
} from '../setup.mjs';

test('parses and de-duplicates manifest entries', () => {
  assert.deepEqual(
    parseManifest('# source|skill\nacme/tools|lint\nacme/tools|lint\nacme/tools#0f3c2a1|verify\nhttps://example.com/skill.git|code-review\n'),
    [
      { source: 'acme/tools', skill: 'lint' },
      { source: 'acme/tools#0f3c2a1', skill: 'verify' },
      { source: 'https://example.com/skill.git', skill: 'code-review' },
    ],
  );
});

test('rejects malformed manifest entries', () => {
  assert.throws(() => parseManifest('acme/tools|lint|ignored\n'), /Invalid skill entry/);
});

test('rejects manifest values that the CLI or cmd.exe would misread', () => {
  for (const line of ['-g|lint', 'https://example.com/x?a=1&calc|lint', 'acme/tools|lint&calc', 'acme/tools|--global', 'acme/tools|%PATH%', 'acme tools|lint']) {
    assert.throws(() => parseManifest(`${line}\n`), /Invalid (source|skill name)/, line);
  }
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
  assert.deepEqual(parseOptions([]), { agents: DEFAULT_AGENTS, prune: false });
  assert.deepEqual(parseOptions(['--agent', 'codex', '-a', 'pi', '--prune']), { agents: ['codex', 'pi'], prune: true });
});

test('accepts the old --global flag and rejects unknown options', () => {
  assert.deepEqual(parseOptions(['--global', '-a', 'codex']), { agents: ['codex'], prune: false });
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

test('prunes only CLI-installed skills that the manifest no longer lists', () => {
  const installed = [
    { name: 'tdd', status: 'tracked', renamedFrom: null },
    { name: 'old-skill', status: 'tracked', renamedFrom: null },
    { name: 'gone-from-disk', status: 'missing', renamedFrom: null },
    { name: 'my-own-skill', status: 'untracked', renamedFrom: null },
    { name: 'review', status: 'tracked', renamedFrom: 'code-review' },
    { name: 'bad&name', status: 'tracked', renamedFrom: null },
  ];
  assert.deepEqual(
    pruneCandidates(installed, [{ source: 'a/b', skill: 'tdd' }, { source: 'a/b', skill: 'code-review' }]),
    ['old-skill', 'gone-from-disk'],
  );
});
