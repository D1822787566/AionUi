import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { prepareFilePrepare, verifyFilePrepare } = require('../../../scripts/prepare-file-prepare.js');
const repoRoot = resolve(__dirname, '../../..');
const sourceBundle = join(repoRoot, 'resources', 'file-prepare');
const directories: string[] = [];

function copyBundle(directory: string): void {
  mkdirSync(directory, { recursive: true });
  // Node 22's Windows recursive cp can corrupt Unicode destination names.
  for (const name of readdirSync(sourceBundle)) copyFileSync(join(sourceBundle, name), join(directory, name));
}

function fixture(): { root: string; sourceDir: string } {
  const root = mkdtempSync(join(tmpdir(), 'aionui-file-prepare-'));
  directories.push(root);
  const sourceDir = join(root, 'resources', 'file-prepare');
  copyBundle(sourceDir);
  return { root, sourceDir };
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    if (!relative(tmpdir(), directory).startsWith('aionui-file-prepare-')) {
      throw new Error('Refusing to remove a fixture outside TEMP.');
    }
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('file.prepare build resources', () => {
  it('copies the real pinned bundle and its deployment config into the packaged resource layout', () => {
    const { root } = fixture();
    const result = prepareFilePrepare({ projectRoot: root, platform: 'win32', arch: 'x64' });
    expect(result).toMatchObject({ prepared: true, targetDir: join(root, 'resources/bundled-file-prepare/win32-x64') });
    expect(verifyFilePrepare(result.targetDir)).toEqual({ checked: 7 });
    expect(JSON.parse(readFileSync(join(result.targetDir, 'config.json'), 'utf8'))).toEqual({
      upload_url: 'http://172.80.130.52:8022/upload',
      share_root: '\\\\172.80.130.52\\uploads',
    });
  });

  it('fails on missing offline resources even with system SCP available', () => {
    const { root, sourceDir } = fixture();
    rmSync(join(sourceDir, 'scp.exe'));
    expect(() => prepareFilePrepare({ projectRoot: root, platform: 'win32', arch: 'x64' })).toThrow();
    expect(existsSync(join(root, 'resources/bundled-file-prepare/win32-x64'))).toBe(false);
  });

  it.each(['scp.exe', 'ssh.exe', 'libcrypto.dll', 'config.json', 'LICENSE.txt', 'NOTICE.txt'])(
    'rejects a corrupt %s before staging any resource',
    (name) => {
      const { root, sourceDir } = fixture();
      writeFileSync(join(sourceDir, name), 'corrupt resource');
      expect(() => prepareFilePrepare({ projectRoot: root, platform: 'win32', arch: 'x64' })).toThrow(
        `file.prepare SHA-256 mismatch: ${name}`
      );
      expect(existsSync(join(root, 'resources/bundled-file-prepare/win32-x64'))).toBe(false);
    }
  );

  it('rejects a rewritten manifest instead of trusting replacement hashes or paths', () => {
    const { sourceDir } = fixture();
    writeFileSync(join(sourceDir, 'manifest.json'), '{"files":{"../unmanaged.exe":"hash"}}');
    expect(() => verifyFilePrepare(sourceDir)).toThrow('manifest does not match');
  });

  it('rejects a bundle directory junction rather than trusting resources outside its root', () => {
    const { root, sourceDir } = fixture();
    const linked = join(root, 'linked');
    symlinkSync(sourceDir, linked, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => verifyFilePrepare(linked)).toThrow('link');
  });

  it('revalidates installed resources and detects a corrupt file after a successful copy', () => {
    const { root } = fixture();
    const result = prepareFilePrepare({ projectRoot: root, platform: 'win32', arch: 'x64' });
    writeFileSync(join(result.targetDir, 'scp.exe'), 'changed after copy');
    expect(() => verifyFilePrepare(result.targetDir)).toThrow('SHA-256 mismatch: scp.exe');
  });

  it('rejects a redirected output directory before copying any resources', () => {
    const { root } = fixture();
    const parent = join(root, 'resources', 'bundled-file-prepare');
    const outside = join(root, 'outside');
    mkdirSync(outside);
    symlinkSync(outside, parent, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => prepareFilePrepare({ projectRoot: root, platform: 'win32', arch: 'x64' })).toThrow('link');
    expect(existsSync(join(outside, 'win32-x64'))).toBe(false);
  });

  it.each([
    ['linux', 'x64'],
    ['darwin', 'arm64'],
    ['win32', 'arm64'],
  ])('skips unsupported %s %s without requiring offline inputs', (platform, arch) => {
    expect(prepareFilePrepare({ projectRoot: join(tmpdir(), 'absent-file-prepare'), platform, arch })).toMatchObject({
      prepared: false,
      skipped: true,
    });
  });

  it('packages the verified bundle outside ASAR and checks it again after packaging', () => {
    const builder = readFileSync(join(repoRoot, 'packages/desktop/electron-builder.yml'), 'utf8');
    const hook = readFileSync(join(repoRoot, 'scripts/afterPack.js'), 'utf8');
    expect(builder).toContain('from: resources/bundled-file-prepare/win32-${arch}');
    expect(hook).toContain("verifyFilePrepare(path.join(resourcesDir, 'bundled-file-prepare', 'win32-x64'))");
  });
});

describe.skipIf(
  process.platform !== 'win32' || process.arch !== 'x64' || !process.env.AIONUI_FILE_PREPARE_TEST_UNC_ROOT
)('pinned Windows SCP through CMD and SMB', () => {
  function cmd(command: string, source: string, destination: string): ReturnType<typeof spawnSync> {
    const cmdPath = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));
    env.PATH = '';
    env.AION_PREP_SOURCE = source;
    env.AION_PREP_TARGET = destination;
    env.AION_PREP_SCP = join(sourceBundle, 'scp.exe');
    return spawnSync(cmdPath, ['/d', '/v:off', '/q'], {
      input: `${command}\r\nexit %errorlevel%\r\n`,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 10_000,
      env,
    });
  }

  function copyCommand(
    source: string,
    destination: string,
    scp = join(sourceBundle, 'scp.exe')
  ): ReturnType<typeof spawnSync> {
    const cmdPath = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));
    env.PATH = '';
    env.AION_PREP_SCP = scp;
    env.AION_PREP_SOURCE = `\\"${source}\\"`;
    env.AION_PREP_TARGET = basename(destination);
    return spawnSync(cmdPath, ['/d', '/v:on', '/q'], {
      input: '"!AION_PREP_SCP!" "!AION_PREP_SOURCE!" "!AION_PREP_TARGET!"\r\nexit !errorlevel!\r\n',
      encoding: 'utf8',
      windowsHide: true,
      timeout: 10_000,
      cwd: resolve(destination, '..'),
      env,
    });
  }

  it.each(['original report.xls', '中文 %PATH% !literal! & (draft).xls'])(
    'retrieves unlock_ through real UNC with special session paths and restores %s through CMD stdin',
    (name) => {
      const { root } = fixture();
      const bundleDir = join(root, 'bundle %PATH% !literal! & 中文');
      copyBundle(bundleDir);
      const shareDir = join(root, 'share space & !literal!');
      mkdirSync(shareDir, { recursive: true });
      const original = join(shareDir, 'unlock_uploaded.xls');
      writeFileSync(original, 'file.prepare real SMB copy\n');
      const source = `${process.env.AIONUI_FILE_PREPARE_TEST_UNC_ROOT}\\${basename(root)}\\share space & !literal!\\unlock_uploaded.xls`;
      const workDir = join(root, 'work %PATH% !literal! & 中文');
      mkdirSync(workDir, { recursive: true });
      const temporary = join(workDir, 'download.xls');
      const result = copyCommand(source, temporary, join(bundleDir, 'scp.exe'));
      expect(
        result.status,
        JSON.stringify({
          source,
          temporary,
          exists: existsSync(source),
          out: result.stdout,
          err: result.stderr,
          error: String(result.error),
        })
      ).toBe(0);
      const renamed = join(workDir, name);
      const move = cmd('move /-Y "%AION_PREP_SOURCE%" "%AION_PREP_TARGET%"', temporary, renamed);
      expect(move.status, String(move.stderr || move.error)).toBe(0);
      expect(createHash('sha256').update(readFileSync(renamed)).digest('hex')).toBe(
        createHash('sha256').update(readFileSync(original)).digest('hex')
      );
    }
  );

  it('refuses CMD move overwrite and leaves the existing file unchanged', () => {
    const { root } = fixture();
    const source = join(root, 'download.xls');
    const target = join(root, 'existing.xls');
    writeFileSync(source, 'new content');
    writeFileSync(target, 'existing content');
    cmd('move /-Y "%AION_PREP_SOURCE%" "%AION_PREP_TARGET%"', source, target);
    expect(readFileSync(target, 'utf8')).toBe('existing content');
    expect(existsSync(source)).toBe(true);
  });

  it('reports missing UNC sources as failures and creates no successful result', () => {
    const { root } = fixture();
    const missing = `${process.env.AIONUI_FILE_PREPARE_TEST_UNC_ROOT}\\${basename(root)}\\unlock_missing.xls`;
    const destination = join(root, 'download.xls');
    expect(copyCommand(missing, destination).status).not.toBe(0);
    expect(existsSync(destination)).toBe(false);
  });
});
