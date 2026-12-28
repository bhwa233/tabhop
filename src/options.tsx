import { createRoot } from 'react-dom/client';
import { Settings } from './settings';
import {
  defaults,
  preferences,
  resolveLocale,
  loadMessages,
  type Prefs,
} from './shared';
import type { Run } from './model';

const root = createRoot(document.getElementById('root')!);
const theme = matchMedia('(prefers-color-scheme: dark)');
let revision = 0;
let prefs = defaults;

function applyTheme() {
  document.documentElement.classList.toggle(
    'dark',
    prefs.theme === 'auto' ? theme.matches : prefs.theme === 'dark',
  );
}

const run: Run = async (command, _, extra) => {
  try {
    const reply = await chrome.runtime.sendMessage({ command, ...extra });
    if (reply.error) throw Error(reply.error);
    return true;
  } catch (error) {
    window.alert(error instanceof Error ? error.message : String(error));
    return false;
  }
};

async function refresh() {
  const current = ++revision;
  const [local, commands] = await Promise.all([
    chrome.storage.local.get<{ prefs: Prefs }>({ prefs: defaults }),
    chrome.commands.getAll(),
  ]);
  const next = preferences(local.prefs);
  const locale = resolveLocale(next.language);
  const messages = await loadMessages(locale);
  if (current !== revision) return;
  prefs = next;
  applyTheme();
  document.documentElement.lang = locale === 'zh' ? 'zh-CN' : locale;
  document.title = 'TabHop · ' + messages.settings;
  root.render(
    <Settings
      prefs={prefs}
      run={run}
      shortcuts={Object.fromEntries(commands.map((c) => [c.name, c.shortcut]))}
      t={(key) => messages[key]}
    />,
  );
}

theme.addEventListener('change', applyTheme);
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes.prefs) void refresh();
});
// 从浏览器的快捷键管理页返回时，重新获取实际绑定。
window.addEventListener('focus', refresh);
void refresh();
