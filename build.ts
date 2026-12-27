import { rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { zipSync } from 'fflate';
import { build } from 'esbuild';

const ui = await build({
  entryPoints: ['src/popup.tsx'],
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
  'icon16.png': readFileSync('public/icon16.png'),
  'icon32.png': readFileSync('public/icon32.png'),
  'icon48.png': readFileSync('public/icon48.png'),
  'popup.css': readFileSync('dist/popup.css'),
  'js/popup.js': Buffer.from(ui.outputFiles[0].contents),
};
for (const name of ['background', 'shared'])
  files['js/' + name + '.js'] = readFileSync('dist/src/' + name + '.js');
for (const locale of ['zh_CN', 'en']) {
  const en = locale === 'en';
  const messages: Record<string, string> = {
    name: en ? 'TabHop · Quick tab switcher' : 'TabHop · 快速切换标签页',
    description: en
      ? 'Number tabs 1–9, search across windows and switch by keyboard. Preview pages and reopen closed tabs from the side panel.'
      : '给常用标签页编号，按数字快速切换。跨窗口搜索标题、网址和别名，在侧边栏预览网页、恢复最近关闭的标签页。',
    open_side_panel: en ? 'Toggle side panel' : '开关侧边栏',
    previous_tab: en ? 'Return to previous tab' : '返回上一页签',
    assign_number: en ? 'Number current tab' : '打开编号小窗',
    switch_number: en ? 'Switch by number' : '打开切换小窗',
  };
  for (let i = 1; i <= 9; i++) {
    messages['set' + i] = en
      ? 'Assign number ' + i
      : '将当前页设为 ' + i + ' 号';
    messages['switch' + i] = en
      ? 'Switch to number ' + i
      : '切换到 ' + i + ' 号标签页';
  }
  files['_locales/' + locale + '/messages.json'] = Buffer.from(
    JSON.stringify(
      Object.fromEntries(
        Object.entries(messages).map(([key, message]) => [key, { message }]),
      ),
    ),
  );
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
