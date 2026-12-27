import {
  byRecency,
  defaults,
  preferences,
  english,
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
const { id: windowId } = await chrome.windows.getCurrent();

let prompting = false;
let focusTimer: number | undefined;
function checkPickerFocus() {
  if (!picker) return;
  clearTimeout(focusTimer);
  if (prompting) return;
  // 输入法、权限对话框和窗口切换都可能短暂触发 blur。
  focusTimer = window.setTimeout(async () => {
    const win = await chrome.windows.getCurrent();
    if (!prompting && win.id === windowId && !win.focused) window.close();
  }, 300);
}
if (picker) {
  window.addEventListener('blur', checkPickerFocus);
  chrome.windows.onFocusChanged.addListener(checkPickerFocus);
  checkPickerFocus();
}
export const shortcuts = Object.fromEntries(
  (await chrome.commands.getAll()).map((c) => [c.name, c.shortcut]),
);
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
  preview?: string;
  hidden?: boolean;
  other?: boolean;
  bookmarked?: boolean;
  kind?: 'bookmark' | 'closed' | 'window';
  sessionId?: string;
  timestamp?: number;
  children?: Item[];
  group?: string;
};

export async function readModel() {
  const [session, local, all, permissions] = await Promise.all([
    chrome.storage.session.get<Session>(initial),
    chrome.storage.local.get<Local>({ saved: {}, prefs: defaults }),
    chrome.tabs.query({}),
    chrome.permissions.getAll(),
  ]);
  const { bindings, aliases, recent, opened } = session;
  const { saved } = local;
  const prefs = preferences(local.prefs);
  const en = english(prefs);
  const tabs = all.filter(usable);
  const ordered = byRecency(tabs, recent);
  const active = picker
    ? tabs.find((tab) => tab.id === source)
    : tabs.find((tab) => tab.windowId === windowId && tab.active);
  const images = prefs.capture
    ? await chrome.storage.session.get<Record<string, string>>(
        Object.values(bindings).flatMap((id) => [
          'preview:' + id,
          'hidden:' + id,
        ]),
      )
    : {};
  const items: Item[] = tabs.map((tab) => {
    const id = tab.id!,
      key = numberOf(bindings, id) || '';
    const alias = aliases[id] || saved[key]?.alias || '';
    return {
      key,
      id,
      tab,
      url: tab.url || tab.pendingUrl || '',
      name: alias || tab.title || tab.url || (en ? 'Untitled' : '无标题'),
      alias,
      saved: !!saved[key],
      preview: images['preview:' + id],
      hidden: !!images['hidden:' + id],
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
    bookmarks: !!permissions.permissions?.includes('bookmarks'),
    sessions: !!permissions.permissions?.includes('sessions'),
    search: !!permissions.permissions?.includes('search'),
    en,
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
export let data = await readModel();
let revision = 0;
const listeners = new Set<() => void>();
export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
async function refresh() {
  const n = ++revision;
  const next = await readModel();
  if (n !== revision) return;
  data = next;
  listeners.forEach((fn) => fn());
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
chrome.permissions.onAdded.addListener(refresh);
chrome.permissions.onRemoved.addListener(refresh);
chrome.storage.onChanged.addListener(refresh);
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
export async function permission(
  name: 'search' | 'bookmarks' | 'sessions',
  enable = true,
) {
  const request: chrome.permissions.Permissions = { permissions: [name] };
  prompting = true;
  try {
    return await (enable
      ? chrome.permissions.request(request)
      : chrome.permissions.remove(request));
  } catch {
    return false;
  } finally {
    prompting = false;
    checkPickerFocus();
  }
}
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
export const t = (zh: string, en: string) => (data.en ? en : zh);
export function host(url: string) {
  if (!url) return '';
  const page = new URL(url);
  return page.protocol === 'file:'
    ? t('本地文件', 'Local file')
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
