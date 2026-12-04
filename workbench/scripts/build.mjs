import { build } from 'esbuild';
import { cp, copyFile, mkdir, readdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
await build({
  entryPoints: { app: 'src/app.mjs', worker: 'src/worker.mjs', hardware: 'src/hardware.mjs', components:'src/components.mjs' },
  bundle: true,
  format: 'esm',
  target: 'es2022',
  outdir: 'dist',
  minify: true,
  legalComments: 'external',
  loader: { '.ino': 'text', '.c': 'text', '.hex': 'text', '.wrl': 'text' },
});
await Promise.all([
  copyFile('src/index.html', 'dist/index.html'),
  copyFile('src/hardware.html', 'dist/hardware.html'),
  copyFile('src/components.html', 'dist/components.html'),
  cp('assets', 'dist/assets', { recursive: true }),
  mkdir('dist/licenses', { recursive: true }),
]);
await mkdir('dist/assets/step', { recursive: true });
const cadSource='node_modules/occt-import-js/dist/';
await Promise.all([
  copyFile('src/step-import-worker.js','dist/assets/step/step-import-worker.js'),
  ...['occt-import-js.js','occt-import-js.wasm'].map(name=>copyFile(cadSource+name,'dist/assets/step/'+name)),
  ...['license.occt-import-js.txt','license.occt.txt'].map(name=>copyFile(cadSource+name,'dist/licenses/'+name)),
]);
for (const name of ['avr8js', 'three', 'lucide','rp2040js']) {
  const license = (await readdir('node_modules/' + name)).find(file => /^license/i.test(file));
  if (!license) throw new Error('License not found: ' + name);
  await copyFile('node_modules/' + name + '/' + license, 'dist/licenses/' + name + '.txt');
}
