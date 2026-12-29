import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test, beforeEach, afterEach, mock } from 'node:test';
import { setImmediate } from 'node:timers/promises';

beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});
async function advance(ms = 0) {
  mock.timers.tick(ms);
  await setImmediate();
}
import { unzipSync } from 'fflate';

function event<Args extends unknown[]>() {
  let listener: (...args: Args) => Promise<void>;
  return {
    addListener(fn: typeof listener) {
      listener = fn;
    },
    fire: (...args: Args) => listener(...args),
  };
}

async function setup(supportsTab = false) {
  mock.method(console, 'debug', () => {});
  mock.method(
    globalThis,
    'fetch',
    async (url: string) =>
      new Response(readFileSync('switchTab/' + url, 'utf8')),
  );
  const titles = new Map<string, string>();
  const entries = new Map<string, string[]>();
  const onClicked = event<[{ menuItemId: string }, { id: number }]>();
  const onInstalled = event<[]>();
  const onAction = event<[{ id: number; windowId: number }]>();
  const onMessage =
    event<
      [
        { command: string; tabId?: number },
        { url: string },
        (reply: { ok: boolean }) => void,
      ]
    >();
  const onCommand = event<[string, Partial<chrome.tabs.Tab>?]>();
  const panels: number[] = [];
  const onCreated = event<[{ id: number; url: string }]>();
  const onRemoved = event<[number]>();
  const onReplaced = event<[number, number]>();
  const onUpdated = event<[number, { status?: string; url?: string }]>();
  const onActivated = event<[{ tabId: number }]>();
  const previews: Record<string, string> = {};
  const session: Record<string, unknown> = {};
  const local: Record<string, unknown> = {};
  const urls = new Map([
    [11, 'https://one.test/'],
    [22, 'https://two.test/'],
  ]);
  const onConnect = event<
    [
      {
        name: string;
        sender: { url: string };
        onDisconnect: { addListener: Function };
        postMessage: Function;
      },
    ]
  >();
  const captures: number[] = [];
  const badges = new Map<number, string>();
  const windows = new Map([
    [11, 1],
    [22, 2],
  ]);
  const focused: number[] = [];
  let bindings: Record<string, number> = {};
  const permissions = {
    granted: false,
    onRemoved: event<[]>(),
    async contains() {
      return permissions.granted;
    },
    async remove() {
      permissions.granted = false;
      return true;
    },
  };
  const chrome = {
    permissions,
    commands: { onCommand },
    i18n: { getUILanguage: () => 'zh-CN' },
    sidePanel: {
      async open({ windowId }: { windowId: number }) {
        panels.push(windowId);
      },
    },
    storage: {
      local: {
        get: async (defaults: object) =>
          structuredClone({ ...defaults, ...local }),
        set: async (data: object) =>
          Object.assign(local, structuredClone(data)),
      },
      session: {
        get: async (defaults: object) =>
          structuredClone({ ...defaults, ...session, bindings, ...previews }),
        remove: async (keys: string | string[]) => {
          for (const key of [keys].flat()) {
            delete previews[key];
            delete session[key];
          }
        },
        set: async (data: { bindings?: typeof bindings }) => {
          Object.assign(session, structuredClone(data));
          if (data.bindings) bindings = { ...data.bindings };
        },
      },
    },
    action: {
      onClicked: onAction,
      setBadgeText({ tabId, text }: { tabId: number; text: string }) {
        badges.set(tabId, text);
      },
    },
    tabs: {
      onCreated,
      onRemoved,
      onReplaced,
      onUpdated,
      onActivated,
      get: async (id: number) => ({
        id,
        url: urls.get(id),
        active: true,
        status: 'complete',
        windowId: windows.get(id),
      }),
      async captureVisibleTab(windowId: number) {
        captures.push(windowId);
        throw new Error('activeTab required');
      },
      async update(id: number, options: { active: boolean }) {
        assert.equal(options.active, true);
        if (!windows.has(id)) throw new Error('Tab closed');
        return { windowId: windows.get(id) };
      },
      query: async () =>
        Array.from(windows.keys(), (id) => ({ id, url: urls.get(id) })),
      create: async ({ url }: { url: string }) => {
        const id = Math.max(...windows.keys()) + 1;
        windows.set(id, 1);
        urls.set(id, url);
        return { id, url };
      },
    },
    windows: {
      onFocusChanged: event(),
      update(id: number, options: { focused: boolean }) {
        assert.equal(options.focused, true);
        focused.push(id);
      },
    },
    runtime: {
      getURL: (path: string) => path || 'chrome-extension://test/',
      onConnect,
      onStartup: event(),
      onMessage,
      onInstalled,
    },
    contextMenus: {
      ContextType: supportsTab ? { TAB: 'tab' } : {},
      onClicked,
      async removeAll() {
        entries.clear();
        titles.clear();
      },
      create({
        id,
        contexts,
        title,
      }: {
        id: string;
        contexts: string[];
        title: string;
      }) {
        titles.set(id, title);
        entries.set(id, contexts);
      },
    },
    notifications: { create() {} },
  };
  Object.assign(globalThis, { chrome });
  await import(`../../switchTab/js/background.js?test=${crypto.randomUUID()}`);
  return {
    permissions,
    windowApi: chrome.windows,
    command: onCommand.fire,
    action: onAction.fire,
    connect: onConnect.fire,
    local,
    session,
    urls,
    send: (input: object, url = 'sidepanel.html') =>
      new Promise<{ ok?: boolean; error?: string }>((resolve) => {
        onMessage.fire(input as { command: string }, { url }, resolve);
      }),
    panels,
    message: onMessage.fire,
    menu: onClicked.fire,
    install: onInstalled.fire,
    entries,
    titles,
    created: onCreated.fire,
    removed: onRemoved.fire,
    replaced: onReplaced.fire,
    updated: onUpdated.fire,
    activated: onActivated.fire,
    captures,
    previews,
    badges,
    windows,
    focused,
    bindings: () => bindings,
  };
}

test('侧边栏快捷键直接打开当前窗口，保留编号并补齐缺失的预览', async () => {
  const { command, panels, captures, bindings } = await setup();
  await command('set2', { id: 22 });
  const opened = command('open-side-panel', { id: 22, windowId: 2 });
  assert.deepEqual(panels, [2]);
  await opened;
  await advance();
  assert.deepEqual(bindings(), { 2: 22 });
  assert.deepEqual(captures, [2]);
});

test('右键菜单按浏览器能力注册，操作目标标签页并支持取消编号', async () => {
  for (const supported of [false, true]) {
    const { menu, install, entries, badges, bindings } = await setup(supported);
    await install();
    for (const id of ['number', 'set1', 'set9', 'clear']) {
      assert.deepEqual(
        entries.get(id),
        supported ? ['page', 'action', 'tab'] : ['page', 'action'],
      );
    }
    await menu({ menuItemId: 'set9' }, { id: 22 });
    assert.equal(badges.get(22), '9');
    await menu({ menuItemId: 'clear' }, { id: 22 });
    assert.deepEqual(bindings(), {});
    assert.equal(badges.get(22), '');
  }
});

test('点击工具栏图标直接打开当前窗口的侧边栏', async () => {
  const { action, panels } = await setup();
  await action({ id: 22, windowId: 2 });
  assert.deepEqual(panels, [2]);
});

test('小窗和侧边栏可以互相切换、取消对方设置的编号', async () => {
  const { message, bindings, focused, badges } = await setup();
  const send = (url: string, command: string, tabId?: number) =>
    new Promise<void>((resolve) => {
      const accepted = message({ command, tabId }, { url }, (reply) => {
        assert.equal(reply.ok, true);
        resolve();
      });
      assert.equal(accepted, true);
    });
  await send('sidepanel.html', 'set4', 22);
  await send('picker.html?mode=switch&origin=11', 'switch4');
  await send('picker.html?mode=switch&origin=11', 'set1', 11);
  await send('sidepanel.html', 'switch1');
  assert.deepEqual(focused, [2, 1]);
  await send('sidepanel.html', 'clear', 11);
  assert.equal(badges.get(11), '');
  assert.deepEqual(bindings(), { 4: 22 });
});

test('同一标签页改号、重复设置、另一页占用编号', async () => {
  const { command, badges, bindings } = await setup();
  await command('set1', { id: 11 });
  await command('set9', { id: 11 });
  await command('set9', { id: 11 });
  assert.deepEqual(bindings(), { 9: 11 });
  assert.equal(badges.get(11), '9');
  await command('set9', { id: 22 });
  assert.deepEqual(bindings(), { 9: 22 });
  assert.equal(badges.get(11), '');
  assert.equal(badges.get(22), '9');
});

test('连续编号后立即切换，使用标签页移动后的窗口', async () => {
  const { command, windows, focused, bindings } = await setup();
  await Promise.all([
    command('set1', { id: 11 }),
    command('set2', { id: 22 }),
    command('switch2'),
  ]);
  assert.deepEqual(bindings(), { 1: 11, 2: 22 });
  windows.set(11, 3);
  await command('switch1');
  assert.deepEqual(focused, [2, 3]);
});

test('导航后恢复 Badge，标签页被替换后转移编号', async () => {
  const { command, updated, replaced, badges, bindings } = await setup();
  await command('set4', { id: 11 });
  badges.clear();
  await updated(11, { status: 'loading' });
  assert.equal(badges.get(11), '4');
  await replaced(33, 11);
  assert.deepEqual(bindings(), { 4: 33 });
  assert.equal(badges.get(33), '4');
});

test('关闭和切换交错时清除失效编号，不聚焦旧窗口', async () => {
  const { command, removed, windows, focused, bindings } = await setup();
  await command('set1', { id: 11 });
  await command('set2', { id: 22 });
  await removed(11);
  await command('switch1');
  windows.delete(22);
  await command('switch2');
  assert.deepEqual(focused, []);
  assert.deepEqual(bindings(), {});
});

test('只为编号页请求截图，没有授权时仍能切换，切换时不等待预览更新', async () => {
  const { command, captures, previews, activated, focused } = await setup();
  await activated({ tabId: 11 });
  assert.deepEqual(captures, []);
  await command('set1', { id: 11 });
  await command('set2', { id: 22 });
  await advance();
  assert.deepEqual(captures, [1, 2]);
  previews['preview:11'] = 'old';
  await activated({ tabId: 11 });
  await command('switch2', { id: 11 });
  assert.deepEqual(captures, [1, 2]);
  assert.deepEqual(focused, [2]);
  assert.equal(previews['preview:11'], 'old');
});

test('改号保留同一页的预览，覆盖、跳转、取消和关闭清理旧图', async () => {
  const { command, menu, previews, updated, removed } = await setup();
  await command('set1', { id: 11 });
  previews['preview:11'] = 'old';
  await command('set2', { id: 11 });
  assert.equal(previews['preview:11'], 'old');
  await command('set2', { id: 22 });
  assert.deepEqual(previews, {});
  previews['preview:22'] = 'page';
  await updated(22, { url: 'https://example.org/new' });
  assert.deepEqual(previews, {});
  previews['preview:22'] = 'new';
  await menu({ menuItemId: 'clear' }, { id: 22 });
  assert.deepEqual(previews, {});
  await command('set4', { id: 11 });
  previews['preview:11'] = 'closed';
  await removed(11);
  assert.deepEqual(previews, {});
});

test('快速切换不等待截图，同窗口无需重复聚焦', async () => {
  const { command, focused, captures, activated, send } = await setup();
  await command('set1', { id: 11 });
  await activated({ tabId: 11 });
  await command('switch1', { id: 11, windowId: 1 });
  assert.deepEqual(focused, []);
  await advance(999);
  assert.deepEqual(captures, []);
  await send({ command: 'toggle-preview', tabId: 11, value: 'hide' });
  await advance(1);
  assert.deepEqual(captures, []);
});

test('截图尚未返回时仍能跨窗口切换，清空缓存后丢弃在途截图', async () => {
  const { command, focused, send } = await setup();
  let finish!: (image: string) => void;
  const blocked = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const capture = mock.method(chrome.tabs, 'captureVisibleTab', () => blocked);
  await command('set1', { id: 11 });
  await advance();
  assert.equal(capture.mock.callCount(), 1);
  await command('set2', { id: 22 });
  await command('switch2', { id: 11, windowId: 1 });
  assert.deepEqual(focused, [2]);
  await send({ command: 'purge' });
  const decode = mock.method(globalThis, 'fetch', () => Promise.reject());
  finish('data:image/jpeg;base64,');
  await advance();
  assert.equal(decode.mock.callCount(), 0);
  decode.mock.restore();
});

test('停留一秒后更新截图，返回上一页优先使用历史 ID', async () => {
  const { command, activated, captures, focused } = await setup();
  await command('set1', { id: 11 });
  await activated({ tabId: 11 });
  await advance(1000);
  assert.deepEqual(captures, [1]);
  await activated({ tabId: 22 });
  const query = mock.method(chrome.tabs, 'query');
  await command('previous-tab', { id: 22, windowId: 2 });
  assert.equal(query.mock.callCount(), 0);
  assert.deepEqual(focused, [1]);
});

const nativeLocales = [
  'zh_CN',
  'zh_TW',
  'en',
  'ja',
  'ko',
  'de',
  'fr',
  'es',
  'pt_BR',
  'ru',
];
test('语言匹配、回退及每种语言的文本和占位符', () => {
  for (const [input, expected] of Object.entries({
    'zh-HK': 'zh-TW',
    'zh-Hant': 'zh-TW',
    'zh-CN': 'zh',
    pt_BR: 'pt-BR',
    'fr-CA': 'fr',
    it: 'en',
  }))
    assert.equal(resolveLocale(input), expected);
  const read = (code: string) =>
    JSON.parse(readFileSync('locales/' + code + '.json', 'utf8'));
  const base = read('en');
  for (const code of Object.keys(languages)) {
    const text = read(code);
    assert.deepEqual(Object.keys(text).sort(), Object.keys(base).sort());
    for (const key of Object.keys(base)) {
      assert.ok(text[key].trim());
      assert.equal(text[key].includes('{n}'), base[key].includes('{n}'));
    }
  }
});
test('语言设置即时更新右键菜单并保留原有菜单项目', async () => {
  const { install, send, titles, local } = await setup();
  await install();
  assert.equal(titles.get('set1'), '第 1 号');
  await send({ command: 'preferences', options: { language: 'de' } });
  assert.equal(titles.get('set1'), 'Nummer 1');
  assert.equal(titles.size, 11);
  assert.equal((local.prefs as typeof defaults).language, 'de');
});

test('独立设置页可修改偏好和清除预览，不能通过消息切换标签', async () => {
  const { send, message, local, previews } = await setup();
  const url = 'options.html';
  await send({ command: 'preferences', options: { theme: 'dark' } }, url);
  assert.equal((local.prefs as typeof defaults).theme, 'dark');
  previews['preview:11'] = 'test';
  await send({ command: 'purge' }, url);
  assert.deepEqual(previews, {});
  assert.equal(
    message({ command: 'activate', tabId: 11 }, { url }, () => assert.fail()),
    undefined,
  );
});

test('发布包与本地安装目录一致，命令说明与编号一致', () => {
  const files = unzipSync(readFileSync('switchTab.zip'));
  for (const [path, bytes] of Object.entries(files)) {
    if (!path.endsWith('.js')) continue;
    const imports = Buffer.from(bytes)
      .toString()
      .matchAll(/['"]\.\/(chunk-[\w-]+\.js)['"]/g);
    for (const [, file] of imports) assert.ok(files['js/' + file], file);
  }
  const fixedFiles = Object.keys(files).filter(
    (path) => !/^js\/chunk-[\w-]+\.js$/.test(path),
  );
  assert.deepEqual(fixedFiles.sort(), [
    ...nativeLocales
      .map((locale) => '_locales/' + locale + '/messages.json')
      .sort(),
    'icon.png',
    'icon16.png',
    'icon32.png',
    'icon48.png',
    'js/background.js',
    'js/early.js',
    'js/model.js',
    'js/options.js',
    'js/popup.js',
    'js/shared.js',
    ...Object.keys(languages)
      .map((code) => 'lang/' + code + '.json')
      .sort(),
    'manifest.json',
    'options.html',
    'picker.html',
    'popup.css',
    'sidepanel.html',
  ]);
  for (const [path, data] of Object.entries(files)) {
    assert.deepEqual(Buffer.from(data), readFileSync(`switchTab/${path}`));
  }
  const manifest = JSON.parse(Buffer.from(files['manifest.json']).toString());
  assert.equal(manifest.action.default_popup, undefined);
  assert.ok(manifest.permissions.includes('sidePanel'));
  assert.ok(manifest.permissions.includes('activeTab'));
  assert.ok(manifest.permissions.includes('favicon'));
  assert.ok(manifest.permissions.includes('sessions'));
  assert.equal(manifest.permissions.includes('tabCapture'), false);
  assert.equal(manifest.options_page, 'options.html');
  assert.match(
    Buffer.from(files['options.html']).toString(),
    /src="js\/options.js"/,
  );
  assert.equal(manifest.side_panel.default_path, 'sidepanel.html');
  assert.deepEqual(files['sidepanel.html'], files['picker.html']);
  assert.equal(manifest.optional_permissions, undefined);
  assert.equal(manifest.name, 'TabHop');
  for (const permission of ['bookmarks', 'search', 'history'])
    assert.ok(!manifest.permissions.includes(permission));
  for (const size of [16, 32, 48, 128]) {
    const icon = manifest.icons[size];
    assert.equal(icon, manifest.action.default_icon[size]);
    assert.equal(Buffer.from(files[icon]).readUInt32BE(16), size);
  }
  assert.equal(manifest.host_permissions, undefined);
  assert.deepEqual(manifest.optional_host_permissions, ['<all_urls>']);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(
    manifest.commands['open-side-panel'].suggested_key.default,
    'Alt+S',
  );
  assert.equal(
    Object.values<{ suggested_key?: unknown }>(manifest.commands).filter(
      (c) => c.suggested_key,
    ).length,
    4,
  );
  assert.equal(manifest.version, '2.2.0');
  const messages = nativeLocales.map((locale) =>
    JSON.parse(
      Buffer.from(files['_locales/' + locale + '/messages.json']).toString(),
    ),
  );
  assert.deepEqual(
    Object.keys(messages[0]).sort(),
    Object.keys(messages[1]).sort(),
  );
  for (const language of messages) {
    assert.ok(language.description.message.length <= 132);
    assert.ok(language.name.message.includes('TabHop'));
    for (const { description } of Object.values(manifest.commands) as {
      description: string;
    }[]) {
      assert.ok(language[description.slice(6, -2)]?.message);
    }
  }
  assert.equal(
    manifest.commands['assign-number'].suggested_key.default,
    'Ctrl+Q',
  );
  assert.equal(
    manifest.commands['switch-number'].suggested_key.default,
    'Alt+Q',
  );
  assert.equal(
    manifest.commands['previous-tab'].suggested_key.default,
    'Alt+W',
  );
  for (let n = 1; n <= 9; n++) {
    for (const prefix of ['set', 'switch']) {
      assert.equal(
        manifest.commands[prefix + n].description.match(/\d+/)[0],
        String(n),
      );
    }
  }
});
test('独立返回命令不改变数字键行为，关闭的页签从历史移除', async () => {
  const { command, activated, removed, windows, focused } = await setup();
  await activated({ tabId: 11 });
  await activated({ tabId: 22 });
  await command('set1', { id: 22 });
  await command('switch1', { id: 22 });
  await command('previous-tab', { id: 22 });
  assert.deepEqual(focused, [2, 1]);
  windows.delete(11);
  await removed(11);
  await command('previous-tab', { id: 22 });
  assert.deepEqual(focused, [2, 1]);
});
test('快捷键和工具栏按钮只切换当前窗口的侧边栏', async () => {
  const { connect, command, action, panels } = await setup();
  const actions: string[] = [];
  connect({
    name: 'panel:1',
    sender: { url: 'sidepanel.html' },
    onDisconnect: { addListener() {} },
    postMessage: (a: string) => actions.push(a),
  });
  await command('open-side-panel', { id: 11, windowId: 1 });
  await command('open-side-panel', { id: 22, windowId: 2 });
  await action({ id: 11, windowId: 1 });
  await action({ id: 22, windowId: 2 });
  assert.deepEqual(actions, ['toggle', 'toggle']);
  assert.deepEqual(panels, [2, 2]);
});
test('移除自动编号命令和菜单，手动设置仍可用', async () => {
  const { send, bindings, install, entries } = await setup();
  await install();
  assert.ok(!entries.has('auto'));
  await send({ command: 'auto', tabId: 11 });
  assert.deepEqual(bindings(), {});
  await send({ command: 'set3', tabId: 11 });
  assert.deepEqual(bindings(), { '3': 11 });
});
test('交换及移动编号保留别名、角标和永久网址', async () => {
  const { send, command, session, bindings, badges, local } = await setup();
  await command('set1', { id: 11 });
  await command('set2', { id: 22 });
  await send({ command: 'alias', tabId: 11, value: 'One' });
  await send({ command: 'save', tabId: 11, value: 'https://one.test/' });
  await send({ command: 'swap', key: '1', to: '2' });
  assert.deepEqual(bindings(), { 1: 22, 2: 11 });
  assert.deepEqual(session.aliases, { 11: 'One' });
  assert.deepEqual(local.saved, {
    2: { url: 'https://one.test/', alias: 'One' },
  });
  assert.equal(badges.get(22), '1');
  assert.equal(badges.get(11), '2');
  await send({ command: 'swap', key: '2', to: '5' });
  assert.deepEqual(bindings(), { 1: 22, 5: 11 });
  assert.ok((await send({ command: 'set5', tabId: 22 })).error);
});
test('永久绑定优先复用相同网址，关闭后按需打开且不重复', async () => {
  const { local, install, windows, removed, command, bindings, session } =
    await setup();
  local.saved = { 4: { url: 'https://two.test/', alias: 'My tab' } };
  await install();
  assert.deepEqual(bindings(), { 4: 22 });
  assert.equal(windows.size, 2);
  await removed(22);
  windows.delete(22);
  await command('switch4', { id: 11 });
  await command('switch4', { id: 11 });
  assert.equal(windows.size, 2);
  assert.deepEqual(bindings(), { 4: 12 });
  assert.deepEqual(session.aliases, { 12: 'My tab' });
});
test('关闭截图清空缓存，禁用后不再采集', async () => {
  const { send, captures, command, previews } = await setup();
  previews['preview:11'] = 'old';
  await send({ command: 'preferences', options: { capture: false } });
  await command('set1', { id: 11 });
  assert.deepEqual(previews, {});
  assert.deepEqual(captures, []);
});
import { closedTabs, loadPinyin, searchRows, running } from '../src/results.js';
import {
  defaults,
  pickerBounds,
  preferences,
  languages,
  resolveLocale,
} from '../src/shared.js';
import type { Item } from '../src/model.js';

function fixture(
  id: number,
  key = '',
  url = 'https://example.org/?id=1',
): Item {
  return {
    id,
    tab: {
      id,
      windowId: id === 3 ? 2 : 1,
      index: id,
      title: '开发文档',
    } as chrome.tabs.Tab,
    key,
    url,
    alias: '工具',
    name: '工具',
    saved: false,
    other: id === 3,
  };
}
test('最近关闭只保留前 20 个可单独恢复的页面，搜索保留同网址的不同会话', async () => {
  await setup();
  const sessions = Array.from({ length: 25 }, (_, index) => ({
    lastModified: 100 - index,
    tab: {
      ...fixture(index).tab!,
      url: 'https://example.org/',
      sessionId: String(index),
    },
  }));
  const rows = closedTabs([
    { lastModified: 102 },
    { lastModified: 101, tab: { ...sessions[0].tab, incognito: true } },
    {
      lastModified: 100,
      tab: { ...sessions[0].tab, url: 'chrome-extension://test/picker.html' },
    },
    { lastModified: 100, tab: { ...sessions[0].tab, sessionId: undefined } },
    ...sessions,
  ]);
  assert.equal(rows.length, 20);
  assert.equal(rows[0].sessionId, '0');
  assert.equal(rows[19].sessionId, '19');
  assert.ok(rows.every((row) => !row.id && !row.tab));
  assert.equal(searchRows({ recent: rows, slots: [] }, '开发').length, 20);
  assert.equal(searchRows({ recent: rows, slots: [] }, 'unknown').length, 0);
});

test('搜索优先显示编号页，保留同网址的多个真实标签', () => {
  const a = fixture(1, '2'),
    b = fixture(2),
    c = fixture(3, '', a.url + '0');
  const model = { recent: [b, c, a], slots: [a] };
  assert.deepEqual(
    searchRows(model, 'example').map((r) => r.id),
    [1, 2, 3],
  );
  assert.deepEqual(
    running({ ...model, items: [c, b, a], prefs: defaults }).map((r) => r.id),
    [1, 2, 3],
  );
});
test('中文原始标题与别名均支持全拼和首字母', async () => {
  await loadPinyin();
  const a = fixture(1, '1');
  for (const q of ['工具', 'gongju', 'gj', 'kaifawendang', 'kfwd'])
    assert.equal(searchRows({ recent: [a], slots: [a] }, q)[0]?.id, 1);
});
test('未打开的永久绑定可用别名或网址找到，不匹配的输入不产生结果', async () => {
  await loadPinyin();
  const saved: Item = {
    key: '7',
    saved: true,
    url: 'https://docs.test/',
    alias: '文档',
    name: '文档',
  };
  const model = { recent: [fixture(1)], slots: [saved] };
  for (const q of ['docs.test', '文档', 'wd'])
    assert.ok(searchRows(model, q).includes(saved));
  assert.deepEqual(searchRows(model, 'https://unknown.test/'), []);
});
test('两种小窗各自使用默认大小，记忆位置可独立开关', () => {
  const win = { width: 1200, height: 900, top: 20, left: 50 };
  const last = { width: 800, height: 600, left: 21, top: 45 };
  assert.equal(pickerBounds('assign', win, {}, defaults).width, 720);
  assert.equal(pickerBounds('switch', win, {}, defaults).width, 480);
  assert.deepEqual(pickerBounds('switch', win, last, defaults), {
    width: 800,
    height: 600,
    left: 250,
    top: 170,
  });
  assert.deepEqual(
    pickerBounds('assign', win, last, { ...defaults, rememberPosition: true }),
    last,
  );
});
test('单页隐藏预览清理缓存，并在重新允许前跳过补图', async () => {
  const { send, previews, captures } = await setup();
  await send({ command: 'set2', tabId: 11 });
  previews['preview:11'] = 'cached';
  await send({ command: 'toggle-preview', tabId: 11, value: 'hide' });
  assert.equal(previews['preview:11'], undefined);
  const count = captures.length;
  await send({ command: 'preview', tabId: 11 });
  await advance();
  assert.equal(captures.length, count);
  await send({ command: 'toggle-preview', tabId: 11, value: 'show' });
  await advance();
  assert.equal(captures.length, count + 1);
});
test('最近打开按创建时间倒序，切回旧标签不改变顺序，替换与关闭同步更新', async () => {
  const { session, created, activated, removed, replaced } = await setup();
  await created({ id: 11, url: 'https://one.test/' });
  await created({ id: 22, url: 'https://two.test/' });
  await created({
    id: 33,
    url: 'chrome-extension://test/picker.html?mode=switch',
  });
  await activated({ tabId: 11 });
  assert.deepEqual(session.opened, [22, 11]);
  await replaced(44, 11);
  assert.deepEqual(session.opened, [22, 44]);
  await removed(22);
  assert.deepEqual(session.opened, [44]);
});
test('旧版外部打开和恢复消息不再触发操作', async () => {
  const { send, urls, focused, bindings } = await setup();
  const before = [...urls];
  for (const command of [
    'new-tab',
    'new-window',
    'open',
    'restore',
    'web-search',
  ]) {
    await send({ command, tabId: 11, value: 'https://unknown.test/' });
  }
  assert.deepEqual([...urls], before);
  assert.deepEqual(focused, []);
  assert.deepEqual(bindings(), {});
});
test('默认列表，升级优先保留设置页视图和关闭预览的意愿，移除旧分区选项', () => {
  assert.equal(preferences().layout, 'list');
  assert.equal(preferences().widePreview, true);
  const old = {
    layout: 'icons',
    switchLayout: 'cards',
    runningLayout: 'list',
    hover: false,
  };
  const prefs = preferences(old);
  assert.equal(prefs.layout, 'icons');
  assert.equal(prefs.widePreview, false);
  assert.equal(preferences({ switchLayout: 'cards' }).layout, 'cards');
  assert.deepEqual(Object.keys(prefs), Object.keys(defaults));
  assert.equal(preferences({ layout: 'unknown' }).layout, 'list');
});
test('两种小窗在创建时传入首屏主题与语言', async () => {
  const { command, local, windowApi } = await setup();
  const urls: URL[] = [];
  Object.assign(chrome.runtime, {
    getURL: (path: string) => 'chrome-extension://test/' + path,
  });
  Object.assign(windowApi, {
    get: async () => ({ width: 1280, height: 900, left: 0, top: 0 }),
    create: async ({ url }: { url: string }) => {
      urls.push(new URL(url));
    },
  });
  for (const theme of ['dark', 'light', 'auto']) {
    local.prefs = { theme, language: 'zh-TW' };
    for (const mode of ['switch', 'assign']) {
      await command(mode + '-number', { id: 11, windowId: 1 });
      const params = urls.pop()!.searchParams;
      assert.equal(params.get('theme'), theme);
      assert.equal(params.get('locale'), 'zh-TW');
      assert.equal(params.get('mode'), mode);
    }
  }
});

test('再次触发对应快捷键只关闭当前模式的小窗', async () => {
  const { command } = await setup();
  const removed: number[] = [];
  Object.assign(chrome.runtime, {
    getURL: (path: string) => 'chrome-extension://test/' + path,
  });
  Object.assign(chrome.tabs, {
    remove: async (id: number) => removed.push(id),
  });
  const url = chrome.runtime.getURL('picker.html?origin=11&mode=');
  const tab = { id: 22, windowId: 2, url: url + 'switch' };
  await command('assign-number', tab);
  await command('switch-number', {
    ...tab,
    url: chrome.runtime.getURL('options.html?mode=switch'),
  });
  assert.deepEqual(removed, []);
  await command('switch-number', tab);
  await command('assign-number', { id: 23, pendingUrl: url + 'assign' });
  assert.deepEqual(removed, [22, 23]);
});

test('窗口位置超出屏幕时，重试由浏览器决定位置', async () => {
  const { command, windowApi } = await setup();
  Object.assign(chrome.runtime, {
    getURL: (path: string) => 'chrome-extension://test/' + path,
  });
  const attempts: Array<{
    left?: number;
    top?: number;
    width: number;
    height: number;
  }> = [];
  Object.assign(windowApi, {
    get: async () => ({ width: 1600, height: 900, left: 1000, top: 0 }),
    create: async (bounds: (typeof attempts)[number]) => {
      attempts.push(bounds);
      if (bounds.left !== undefined) throw Error('Invalid value for bounds');
    },
  });
  await command('switch-number', { id: 11, windowId: 1 });
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].left, 1560);
  assert.equal(attempts[1].width, 480);
  assert.equal(attempts[1].height, 570);
  assert.ok(!('left' in attempts[1]) && !('top' in attempts[1]));
});

import {
  evictPreviews,
  previewBudget,
  previewable,
  type PreviewIndex,
} from '../src/shared.js';

test('所有标签需授权，授权后自动截图，撤销后退回仅编号并清除', async () => {
  const { send, permissions, activated, captures, previews, local } =
    await setup();
  const request = { command: 'preferences', options: { allTabs: true } };
  assert.ok((await send(request)).error);
  permissions.granted = true;
  await send(request);
  await activated({ tabId: 22 });
  await advance(1000);
  assert.deepEqual(captures, [2]);
  previews['preview:22'] = 'cache';
  permissions.granted = false;
  await permissions.onRemoved.fire();
  assert.equal((local.prefs as typeof defaults).allTabs, false);
  assert.deepEqual(previews, {});
  await activated({ tabId: 11 });
  await advance(1000);
  assert.deepEqual(captures, [2]);
});
test('隐藏单页不影响同网站其他标签，导航和关闭清理缓存', async () => {
  const {
    send,
    permissions,
    activated,
    captures,
    previews,
    urls,
    removed,
    updated,
  } = await setup();
  permissions.granted = true;
  await send({ command: 'preferences', options: { allTabs: true } });
  urls.set(22, 'https://one.test/second');
  previews['preview:11'] = 'a';
  previews['preview:22'] = 'b';
  await send({ command: 'toggle-preview', tabId: 11, value: 'hide' });
  assert.deepEqual({ ...previews }, { 'preview:22': 'b' });
  await activated({ tabId: 11 });
  await activated({ tabId: 22 });
  await advance(1000);
  assert.deepEqual(captures, [2]);
  await send({ command: 'toggle-preview', tabId: 11, value: 'show' });
  await advance();
  assert.deepEqual(captures, [2, 1]);
  previews['preview:11'] = 'a';
  await updated(11, { url: 'https://two.test/' });
  await removed(22);
  assert.deepEqual(previews, {});
});
test('按截图时间清理过期缓存，限制数量和容量，跳过敏感页面', () => {
  const index: PreviewIndex = {};
  for (let id = 1; id <= 51; id++) index[id] = { bytes: 1, time: id };
  assert.deepEqual(evictPreviews(index), [1]);
  index[51].bytes = previewBudget - 2;
  evictPreviews(index);
  assert.deepEqual(Object.keys(index), ['49', '50', '51']);
  for (const url of [
    'file:///a',
    'https://a:b@example.org',
    'chrome://settings',
    'about:blank',
  ])
    assert.equal(previewable({ url } as chrome.tabs.Tab), false);
  assert.equal(
    previewable({
      url: 'https://example.org',
      incognito: true,
    } as chrome.tabs.Tab),
    false,
  );
});
test('30 秒内复用缩略图，切回仅编号释放权限', async () => {
  const { send, permissions, activated, captures, session } = await setup();
  permissions.granted = true;
  await send({ command: 'preferences', options: { allTabs: true } });
  session.previewIndex = { 11: { time: Date.now(), bytes: 50 } };
  await activated({ tabId: 11 });
  await advance(1000);
  assert.deepEqual(captures, []);
  await send({ command: 'preferences', options: { allTabs: false } });
  assert.equal(permissions.granted, false);
});
