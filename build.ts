import { languages, type Messages } from './src/shared.js';
import {
  readdirSync,
  existsSync,
  rmSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname } from 'node:path';
import { zipSync } from 'fflate';
import { build } from 'esbuild';

const ui = await build({
  entryPoints: ['src/model.ts', 'src/popup.tsx', 'src/options.tsx'],
  outdir: 'js',
  splitting: true,
  chunkNames: 'chunk-[hash]',
  bundle: true,
  write: false,
  minify: true,
  format: 'esm',
  target: 'chrome102',
  define: { 'process.env.NODE_ENV': '"production"' },
});

const view = readFileSync('public/popup.html');
const files: Record<string, Buffer> = {
  'manifest.json': readFileSync('public/manifest.json'),
  'icon.png': readFileSync('public/icon.png'),
  'sidepanel.html': view,
  'picker.html': view,
  'options.html': readFileSync('public/options.html'),
  'icon16.png': readFileSync('public/icon16.png'),
  'icon32.png': readFileSync('public/icon32.png'),
  'icon48.png': readFileSync('public/icon48.png'),
  'popup.css': readFileSync('dist/popup.css'),
  'js/early.js': readFileSync('public/early.js'),
};
for (const output of ui.outputFiles)
  files['js/' + basename(output.path)] = Buffer.from(output.contents);
for (const name of ['background', 'shared'])
  files['js/' + name + '.js'] = readFileSync('dist/src/' + name + '.js');
const readLocale = (code: string): Messages =>
  JSON.parse(readFileSync('locales/' + code + '.json', 'utf8'));
const fallback = readLocale('en');
for (const code of Object.keys(languages)) {
  const text = { ...fallback, ...readLocale(code) };
  files['lang/' + code + '.json'] = Buffer.from(JSON.stringify(text));
  const locale = code === 'zh' ? 'zh_CN' : code.replace('-', '_');
  const messages: Record<string, string> = {
    name: 'TabHop',
    description: text.description,
    open_side_panel: text.toggleSidePanel,
    previous_tab: text.previousTab,
    assign_number: text.assignCurrent,
    switch_number: text.switchTabs,
  };
  for (let i = 1; i <= 9; i++) {
    messages['set' + i] = text.setSlot.replace('{n}', String(i));
    messages['switch' + i] = text.switchSlot.replace('{n}', String(i));
  }
  files['_locales/' + locale + '/messages.json'] = Buffer.from(
    JSON.stringify(
      Object.fromEntries(
        Object.entries(messages).map(([key, message]) => [key, { message }]),
      ),
    ),
  );
}
if (existsSync('switchTab/js')) {
  for (const file of readdirSync('switchTab/js')) {
    if (/^chunk-[\w-]+\.js$/.test(file)) rmSync('switchTab/js/' + file);
  }
}
rmSync('switchTab/overview.html', { force: true });
for (const [path, content] of Object.entries(files)) {
  mkdirSync(dirname('switchTab/' + path), { recursive: true });
  writeFileSync('switchTab/' + path, content);
}
const archive = zipSync(files);
writeFileSync('switchTab.zip', archive);
const { version } = JSON.parse(files['manifest.json'].toString());
writeFileSync(`dist/TabHop-${version}.zip`, archive);
