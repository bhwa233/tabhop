export const keys = [...'123456789'];
export type Bindings = Partial<Record<string, number>>;
export type Saved = Record<string, { url: string; alias?: string }>;
export type Session = {
  bindings: Bindings;
  aliases: Record<number, string>;
  recent: number[];
  opened: number[];
};
export const initial: Session = {
  bindings: {},
  aliases: {},
  recent: [],
  opened: [],
};
export const defaults = {
  layout: 'list',
  sort: 'index',
  theme: 'auto',
  rememberSize: true,
  rememberPosition: false,
  size: 'medium',
  domain: true,
  status: true,
  widePreview: true,
  capture: true,
  allTabs: false,
  notify: false,
  closeAfter: false,
  language: 'auto',
};
export type Prefs = typeof defaults;
// 旧版本分别保存了八种视图。优先沿用设置页中显示的已编号视图。
export function preferences(
  raw: Partial<Prefs> & { hover?: boolean; switchLayout?: string } = {},
): Prefs {
  const prefs = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof Prefs)[]) {
    if (typeof raw[key] === typeof defaults[key])
      Object.assign(prefs, { [key]: raw[key] });
  }
  prefs.layout =
    [raw.layout, raw.switchLayout].find(
      (v) => v === 'list' || v === 'cards' || v === 'icons',
    ) ?? defaults.layout;
  if (raw.widePreview === undefined && raw.hover === false)
    prefs.widePreview = false;
  return prefs;
}
export type Local = { saved: Saved; prefs: Prefs };
export const languages = {
  zh: '简体中文',
  'zh-TW': '繁體中文',
  en: 'English',
  ja: '日本語',
  ko: '한국어',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  'pt-BR': 'Português (Brasil)',
  ru: 'Русский',
};
export type Locale = keyof typeof languages;
export type Messages = typeof import('../locales/en.json');
export function resolveLocale(language: string): Locale {
  const code = language === 'auto' ? chrome.i18n.getUILanguage() : language;
  const [base, ...parts] = code.toLowerCase().split(/[-_]/);
  if (base === 'zh')
    return parts.some((p) => ['tw', 'hk', 'mo', 'hant'].includes(p))
      ? 'zh-TW'
      : 'zh';
  if (base === 'pt') return 'pt-BR';
  return Object.hasOwn(languages, base) ? (base as Locale) : 'en';
}
// 每个扩展页面只缓存当前语言，缺失的文案在构建时用英文补齐。
let cached: { locale: Locale; messages: Promise<Messages> } | undefined;
export function loadMessages(locale: Locale) {
  if (cached?.locale === locale) return cached.messages;
  const messages = fetch(
    chrome.runtime.getURL('lang/' + locale + '.json'),
  ).then(async (response) => {
    if (!response.ok) throw Error(response.statusText);
    return (await response.json()) as Messages;
  });
  cached = { locale, messages };
  return messages;
}
export function numberOf(bindings: Bindings, id: number) {
  return keys.find((k) => bindings[k] === id);
}

export function usable(tab: chrome.tabs.Tab) {
  return (
    tab.id !== undefined &&
    !(tab.url || tab.pendingUrl || '').startsWith(chrome.runtime.getURL(''))
  );
}
export function byRecency(tabs: chrome.tabs.Tab[], recent: number[]) {
  const rank = new Map(recent.map((id, i) => [id, i]));
  return [...tabs].sort(
    (a, b) =>
      (rank.get(a.id!) ?? Infinity) - (rank.get(b.id!) ?? Infinity) ||
      b.lastAccessed - a.lastAccessed,
  );
}
export type Bounds = Pick<
  chrome.windows.Window,
  'left' | 'top' | 'width' | 'height'
>;
export function pickerBounds(
  mode: string,
  win: Bounds,
  last: Bounds,
  prefs: Prefs,
) {
  const assign = mode === 'assign';
  const width =
    (prefs.rememberSize && last.width) ||
    Math.min(assign ? 720 : 480, win.width!);
  const height =
    (prefs.rememberSize && last.height) ||
    Math.min(assign ? 560 : 570, win.height!);
  return {
    width,
    height,
    left:
      prefs.rememberPosition && last.left != null
        ? last.left
        : Math.round(win.left! + (win.width! - width) / 2),
    top:
      prefs.rememberPosition && last.top != null
        ? last.top
        : Math.round(win.top! + (win.height! - height) / 2),
  };
}

export const previewPermission = { origins: ['<all_urls>'] };
const previewLimit = 50;
export const previewBudget = 5 * 1024 * 1024;
export type PreviewIndex = Record<number, { bytes: number; time: number }>;
export async function previewIndex(): Promise<PreviewIndex> {
  const { previewIndex } = await chrome.storage.session.get<{
    previewIndex: PreviewIndex;
  }>({ previewIndex: {} });
  return previewIndex;
}
export function previewable(tab?: chrome.tabs.Tab) {
  if (!tab?.url || tab.incognito || !/^https?:\/\//.test(tab.url)) return false;
  const url = new URL(tab.url);
  return !url.username && !url.password;
}
export function evictPreviews(index: PreviewIndex) {
  const ids = Object.keys(index)
    .map(Number)
    .sort((a, b) => index[b].time - index[a].time);
  let total = ids.reduce((sum, id) => sum + index[id].bytes, 0);
  const removed: number[] = [];
  while (ids.length && (ids.length > previewLimit || total > previewBudget)) {
    const id = ids.pop()!;
    total -= index[id].bytes;
    delete index[id];
    removed.push(id);
  }
  return removed;
}
