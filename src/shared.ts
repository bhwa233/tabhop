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
  notify: false,
  toggle: true,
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
export function english(prefs: Prefs) {
  return prefs.language === 'auto'
    ? !chrome.i18n.getUILanguage().startsWith('zh')
    : prefs.language === 'en';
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
export function webUrl(value: string) {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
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
