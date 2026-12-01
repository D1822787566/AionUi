const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const manifest = require('../resources/file-prepare/manifest.json');
const RUNTIME_KEY = `${manifest.platform}-${manifest.arch}`;

function verifyFilePrepare(bundleDir) {
  if (fs.lstatSync(bundleDir).isSymbolicLink()) throw new Error('file.prepare bundle must not be a link.');
  const actual = JSON.parse(fs.readFileSync(path.join(bundleDir, 'manifest.json'), 'utf8'));
  if (JSON.stringify(actual) !== JSON.stringify(manifest)) {
    throw new Error('file.prepare manifest does not match the pinned resources.');
  }
  for (const [relative, expected] of Object.entries(manifest.files)) {
    const file = path.resolve(bundleDir, relative);
    if (!file.startsWith(`${path.resolve(bundleDir)}${path.sep}`) || fs.lstatSync(file).isSymbolicLink()) {
      throw new Error(`file.prepare resource is outside its bundle or is a link: ${relative}`);
    }
    if (!fs.statSync(file).isFile()) throw new Error(`file.prepare resource is not a file: ${relative}`);
    const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    if (hash !== expected.toLowerCase()) throw new Error(`file.prepare SHA-256 mismatch: ${relative}`);
  }
  const binary = fs.readFileSync(path.join(bundleDir, 'scp.exe'));
  const peOffset = binary.length >= 64 ? binary.readUInt32LE(0x3c) : -1;
  if (
    binary.toString('ascii', 0, 2) !== 'MZ' ||
    peOffset < 0 ||
    peOffset + 6 > binary.length ||
    binary.toString('ascii', peOffset, peOffset + 4) !== 'PE\0\0' ||
    binary.readUInt16LE(peOffset + 4) !== 0x8664
  ) {
    throw new Error('file.prepare SCP must be Windows x64 (PE AMD64).');
  }
  return { checked: Object.keys(manifest.files).length };
}

/** Stage the pinned offline bundle; never resolve SCP from PATH or download it. */
function prepareFilePrepare({ projectRoot, platform, arch, sourceDir }) {
  const runtimeKey = `${platform}-${arch}`;
  if (runtimeKey !== RUNTIME_KEY) return { prepared: false, skipped: true, runtimeKey };
  const source = sourceDir || path.join(projectRoot, 'resources', 'file-prepare');
  verifyFilePrepare(source);
  const targetDir = path.join(projectRoot, 'resources', 'bundled-file-prepare', RUNTIME_KEY);
  for (const candidate of [path.dirname(targetDir), targetDir]) {
    if (fs.existsSync(candidate) && fs.lstatSync(candidate).isSymbolicLink()) {
      throw new Error('file.prepare output directory must not be a link.');
    }
  }
  for (const name of ['manifest.json', ...Object.keys(manifest.files)]) {
    const destination = path.join(targetDir, name);
    if (fs.existsSync(destination) && fs.lstatSync(destination).isSymbolicLink()) {
      throw new Error(`file.prepare output resource must not be a link: ${name}`);
    }
  }
  fs.mkdirSync(targetDir, { recursive: true });
  if (path.resolve(source) !== path.resolve(targetDir)) {
    for (const name of ['manifest.json', ...Object.keys(manifest.files)]) {
      fs.copyFileSync(path.join(source, name), path.join(targetDir, name));
    }
  }
  verifyFilePrepare(targetDir);
  return { prepared: true, skipped: false, runtimeKey, targetDir };
}

module.exports = { prepareFilePrepare, verifyFilePrepare };

if (require.main === module) {
  const result = prepareFilePrepare({
    projectRoot: path.resolve(__dirname, '..'),
    platform: process.platform,
    arch: process.arch,
  });
  console.log(`file.prepare resources: ${result.skipped ? 'skipped' : 'verified'} (${result.runtimeKey})`);
}
