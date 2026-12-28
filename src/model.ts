import {
  byRecency,
  defaults,
  preferences,
  resolveLocale,
  loadMessages,
  type Messages,
  initial,
  keys,
  numberOf,
  usable,
  type Local,
  type Session,
} from './shared.js';

export const panel = location.pathname === '/sidepanel.html';
export const picker = location.pathname === '/picker.html';
const params = new URLSearchParams(location.search);
export const assigning = picker && params.get('mode') === 'assign';
export const switching = picker && !assigning;
const source = Number(params.get('origin'));
const currentWindow = chrome.windows.getCurrent();
const commands = chrome.commands.getAll();

export function closePanel() {
  if (chrome.sidePanel?.close && windowId !== undefined)
    return chrome.sidePanel.close({ windowId });
  window.close();
}

export type Item = {
  key: string;
  id?: number;
  tab?: chrome.tabs.Tab;
  name: string;
  url: string;
  alias: string;
  saved: boolean;
  hidden?: boolean;
  other?: boolean;
};

async function readPreferences() {
  const { saved, prefs: raw } = await chrome.storage.local.get<Local>({
    saved: {},
    prefs: defaults,
  });
  const prefs = preferences(raw);
  const locale = resolveLocale(prefs.language);
  return { saved, prefs, locale, messages: await loadMessages(locale) };
}
export async function readModel() {
  const [session, local, all, { id: windowId }] = await Promise.all([
    chrome.storage.session.get<Session>(initial),
    readPreferences(),
    chrome.tabs.query({}),
    currentWindow,
  ]);
  const { bindings, aliases, recent, opened } = session;
  const { saved, prefs, locale, messages } = local;
  const tabs = all.filter(usable);
  const ordered = byRecency(tabs, recent);
  const active = picker
    ? tabs.find((tab) => tab.id === source)
    : tabs.find((tab) => tab.windowId === windowId && tab.active);
  const items: Item[] = tabs.map((tab) => {
    const id = tab.id!,
      key = numberOf(bindings, id) || '';
    const alias = aliases[id] || saved[key]?.alias || '';
    return {
      key,
      id,
      tab,
      url: tab.url || tab.pendingUrl || '',
      name: alias || tab.title || tab.url || messages.untitled,
      alias,
      saved: !!saved[key],

      hidden: hidden.has(id),
      other: tab.windowId !== (active?.windowId ?? windowId),
    };
  });
  const openedIds = new Set(opened);
  const byId = new Map(items.map((row) => [row.id!, row]));
  const slots: Item[] = [];
  for (const key of keys) {
    const item = byId.get(bindings[key]!);
    if (item) slots.push(item);
    else if (saved[key])
      slots.push({
        key,
        saved: true,
        url: saved[key].url,
        alias: saved[key].alias || '',
        name: saved[key].alias || saved[key].url,
      });
  }
  return {
    prefs,
    locale,
    messages,
    items,
    slots,
    current: byId.get(active?.id!),
    opened: [
      ...opened.flatMap((id) => byId.get(id) ?? []),
      ...items.filter((row) => !openedIds.has(row.id!)),
    ],
    recent: ordered.map((tab) => byId.get(tab.id!)!),
  };
}
export type Model = Awaited<ReturnType<typeof readModel>>;
const hidden = new Set<number>();
const firstRead = readModel();
const { id: windowId, focused } = await currentWindow;
if (picker) {
  let pending: number | undefined;
  function cancelCheck() {
    clearTimeout(pending);
    pending = undefined;
  }
  // 输入法和系统切窗可能短暂失焦。重复事件共用首次计时，回焦也撤销在途查询。
  function confirmBlur() {
    if (pending !== undefined) return;
    const timer = window.setTimeout(async () => {
      const win = await chrome.windows.getCurrent();
      if (pending !== timer) return;
      pending = undefined;
      if (win.id === windowId && !win.focused) window.close();
    }, 50);
    pending = timer;
  }
  window.addEventListener('blur', confirmBlur);
  window.addEventListener('focus', cancelCheck);
  chrome.windows.onFocusChanged.addListener((id) => {
    if (id === chrome.windows.WINDOW_ID_NONE) return confirmBlur();
    cancelCheck();
    if (id !== windowId) window.close();
  });
  if (!focused) confirmBlur();
}
export const shortcuts = Object.fromEntries(
  (await commands).map((c) => [c.name, c.shortcut]),
);
export let data = await firstRead;
const listeners = new Set<() => void>();
export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
// 仅展示预览时读取图像，更新截图不触发标签列表全量刷新。
const images = new Map<number, string | null>();
const previewListeners = new Set<() => void>();
export function subscribePreviews(fn: () => void) {
  previewListeners.add(fn);
  return () => {
    previewListeners.delete(fn);
  };
}
export function previewFor(id?: number) {
  return id === undefined ? undefined : images.get(id);
}
export async function loadPreview(id: number) {
  if (images.has(id)) return;
  images.set(id, null);
  const key = 'preview:' + id;
  const result = await chrome.storage.session.get<Record<string, string>>(key);
  if (
    images.get(id) === null &&
    data.prefs.capture &&
    data.slots.some((r) => r.id === id)
  ) {
    images.set(id, result[key] || '');
    previewListeners.forEach((fn) => fn());
  }
}

let scheduled = false;
let reading = false;
function refresh() {
  if (scheduled) return;
  scheduled = true;
  if (!reading) window.setTimeout(update, 16);
}
async function update() {
  scheduled = false;
  reading = true;
  try {
    data = await readModel();
    for (const id of images.keys()) {
      if (!data.prefs.capture || !data.slots.some((row) => row.id === id))
        images.delete(id);
    }
    listeners.forEach((fn) => fn());
  } finally {
    reading = false;
    if (scheduled) window.setTimeout(update, 16);
  }
}
if (panel) {
  function connect() {
    const port = chrome.runtime.connect({ name: 'panel:' + windowId });
    port.onMessage.addListener((action) => {
      if (action === 'toggle' && data.prefs.toggle) void closePanel();
    });
    port.onDisconnect.addListener(() => {
      if (chrome.runtime.id) connect();
    });
  }
  connect();
}
const flags = data.slots.flatMap((row) =>
  row.id === undefined ? [] : ['hidden:' + row.id],
);
if (flags.length)
  void chrome.storage.session.get(flags).then((values) => {
    for (const key of flags) {
      if (values[key]) hidden.add(Number(key.slice(7)));
    }
    if (hidden.size) refresh();
  });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') {
    if (changes.prefs || changes.saved) refresh();
    return;
  }
  if (area !== 'session') return;
  for (const [key, change] of Object.entries(changes)) {
    if (key.startsWith('preview:')) {
      const id = Number(key.slice(8));
      if (images.has(id)) {
        images.set(
          id,
          typeof change.newValue === 'string' ? change.newValue : '',
        );
        previewListeners.forEach((fn) => fn());
      }
    } else if (key.startsWith('hidden:')) {
      const id = Number(key.slice(7));
      if (change.newValue) hidden.add(id);
      else hidden.delete(id);
      refresh();
    } else if (Object.hasOwn(initial, key)) refresh();
  }
});
if (picker)
  chrome.windows.onBoundsChanged.addListener(
    ({ id, state, width, height, left, top }) => {
      if (id !== windowId || state !== 'normal') return;
      const { rememberSize, rememberPosition } = data.prefs;
      if (rememberSize || rememberPosition)
        void chrome.storage.local.set({
          ['bounds:' + params.get('mode')]: {
            ...(rememberSize ? { width, height } : {}),
            ...(rememberPosition ? { left, top } : {}),
          },
        });
    },
  );
chrome.tabs.onActivated.addListener(refresh);
chrome.tabs.onUpdated.addListener((_id, c) => {
  if (
    [
      'title',
      'url',
      'pinned',
      'audible',
      'mutedInfo',
      'discarded',
      'status',
      'favIconUrl',
    ].some((k) => k in c)
  )
    void refresh();
});
chrome.tabs.onCreated.addListener(refresh);
chrome.tabs.onRemoved.addListener(refresh);
chrome.tabs.onAttached.addListener(refresh);
chrome.tabs.onMoved.addListener(refresh);
if (picker && data.current?.key)
  void chrome.runtime.sendMessage({
    command: 'preview',
    tabId: data.current.id,
  });
export const t = (key: keyof Messages) => data.messages[key];
export function host(url: string) {
  if (!url) return '';
  const page = new URL(url);
  return page.protocol === 'file:'
    ? t('localFile')
    : page.host || page.protocol;
}
export function favicon(url: string) {
  const icon = new URL(chrome.runtime.getURL('/_favicon/'));
  icon.searchParams.set('pageUrl', url);
  icon.searchParams.set('size', '32');
  return icon.href;
}
export type Run = (
  command: string,
  tabId?: number,
  extra?: Record<string, unknown>,
) => Promise<boolean>;
