import { build } from 'esbuild';
import { mkdtemp, readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(here, '../..');
const work = await mkdtemp(path.join(os.tmpdir(), 'aionui-oia-build-'));
const stage = path.join(work, 'package');
await mkdir(stage);
const result = await build({
  absWorkingDir: root,
  entryPoints: [path.join(here, 'src/index.tsx')],
  outfile: path.join(stage, 'runtime.js'),
  bundle: true,
  metafile: true,
  minify: true,
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'eof',
  loader: { '.woff': 'dataurl', '.woff2': 'dataurl', '.ttf': 'dataurl' },
});
for (const file of ['prompt.txt', 'LICENSE.dsh-genui', 'UPSTREAM.json'])
  await copyFile(path.join(here, file), path.join(stage, file));
let notices = '';
const packageDirectories = new Map();
for (const input of Object.keys(result.metafile.inputs)) {
  const normalized = input.replaceAll('\\', '/');
  const matches = [...normalized.matchAll(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)/g)];
  const match = matches.at(-1);
  if (match) packageDirectories.set(match[1], path.resolve(root, normalized.slice(0, match.index + match[0].length)));
}
for (const [name, directory] of [...packageDirectories].sort(([a], [b]) => a.localeCompare(b))) {
  const metadata = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8'));
  notices += `\n--- ${name}@${metadata.version} (${metadata.license ?? 'see source'}) ---\n`;
  let found = false;
  for (const candidate of [
    'LICENSE',
    'LICENSE.md',
    'LICENSE.txt',
    'license',
    'license.md',
    'license.txt',
    'LICENCE',
    'NOTICE',
    'NOTICE.md',
  ]) {
    try {
      notices += (await readFile(path.join(directory, candidate), 'utf8')) + '\n';
      found = true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  if (!found) notices += 'License identifiers and retained source comments apply.\n';
}
await writeFile(path.join(stage, 'THIRD_PARTY_NOTICES.txt'), notices);
const names = [
  'runtime.js',
  'runtime.css',
  'prompt.txt',
  'LICENSE.dsh-genui',
  'UPSTREAM.json',
  'THIRD_PARTY_NOTICES.txt',
];
const files = Object.fromEntries(
  await Promise.all(
    names.map(async (name) => [
      name,
      createHash('sha256')
        .update(await readFile(path.join(stage, name)))
        .digest('hex'),
    ])
  )
);
await writeFile(
  path.join(stage, 'aion-extension.json'),
  JSON.stringify(
    {
      name: 'interactive-answers',
      display_name: 'Interactive answers',
      description: 'Offline interactive tables, charts and forms inside answers',
      version: '1.0.0',
      license: 'MIT',
      engine: { aionui: '>=0.1.0' },
      contributes: {
        answer_renderer: {
          protocol: 'dsh-ui/1',
          script: 'runtime.js',
          style: 'runtime.css',
          prompt: 'prompt.txt',
          files,
        },
      },
    },
    null,
    2
  )
);
const output = path.resolve(
  process.argv[2] ?? path.join(root, '../experiments/optional-interactive-answers/interactive-answers-1.0.0.zip')
);
await mkdir(path.dirname(output), { recursive: true });
execFileSync('python', [
  '-c',
  'import pathlib,zipfile,sys; r=pathlib.Path(sys.argv[1]); z=zipfile.ZipFile(sys.argv[2],"w",zipfile.ZIP_DEFLATED); [z.write(p,p.relative_to(r).as_posix()) for p in sorted(r.rglob("*")) if p.is_file()]; z.close()',
  stage,
  output,
]);
console.log(`PACKAGE=${output}`);
console.log(
  `SHA256=${createHash('sha256')
    .update(await readFile(output))
    .digest('hex')}`
);
