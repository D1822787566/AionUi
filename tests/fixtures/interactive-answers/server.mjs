import { createServer } from 'vite';
import UnoCSS from 'unocss/vite';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const data = JSON.parse(
  await readFile(path.resolve(root, '../experiments/optional-interactive-answers/browser-auth.json'), 'utf8')
);
const configure = (proxy) => {
  const auth = (req) => {
    req.setHeader('authorization', `Bearer ${data.token}`);
    req.setHeader('x-csrf-token', data.csrf);
    req.setHeader('cookie', `aionui-csrf-token=${data.csrf}`);
  };
  proxy.on('proxyReq', auth);
  proxy.on('proxyReqWs', auth);
};
const server = await createServer({
  root,
  configFile: false,
  plugins: [
    UnoCSS({ configFile: path.join(root, 'uno.config.ts') }),
    {
      name: 'oia-fixture',
      configureServer(server) {
        server.middlewares.use('/oia-fixture-data', (_req, res) => {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ text: data.text }));
        });
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.join(root, 'packages/desktop/src'),
      '@renderer': path.join(root, 'packages/desktop/src/renderer'),
    },
  },
  esbuild: { jsx: 'automatic' },
  server: {
    host: '127.0.0.1',
    port: 18142,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:18143', configure },
      '/ws': { target: 'ws://127.0.0.1:18143', ws: true, configure },
    },
  },
});
await server.listen();
console.log('OIA_UI_READY http://127.0.0.1:18142/tests/fixtures/interactive-answers/');
