import type { Item, Model } from './model';

let pinyin: typeof import('pinyin-pro').pinyin | undefined;
export async function loadPinyin() {
  pinyin = (await import('pinyin-pro')).pinyin;
}

const phonetics = new Map<string, string>();
function score(row: Item, q: string) {
  const titles = [row.name, row.tab?.title || '', row.alias].map((s) =>
    s.toLowerCase(),
  );
  if (titles.includes(q)) return 5;
  if (titles.some((s) => s.startsWith(q))) return 4;
  if (titles.some((s) => s.includes(q))) return 3;
  if (row.url.toLowerCase().includes(q)) return 2;
  if (!pinyin || !/^[a-z]+$/.test(q)) return 0;
  for (const title of titles) {
    if (!/[\u3400-\u9fff]/.test(title)) continue;
    if (!phonetics.has(title)) {
      if (phonetics.size >= 500) phonetics.clear();
      const parts = pinyin(title.slice(0, 256), {
        type: 'array',
        toneType: 'none',
        v: true,
      });
      phonetics.set(
        title,
        parts.join('') + ' ' + parts.map((s) => s[0]).join(''),
      );
    }
    if (phonetics.get(title)!.includes(q)) return 1;
  }
  return 0;
}
export function running({
  items,
  prefs,
  recent,
}: Pick<Model, 'items' | 'prefs' | 'recent'>) {
  const list = prefs.sort === 'recent' ? recent : items;
  const domain = (r: Item) =>
    URL.canParse(r.url) ? new URL(r.url).hostname : r.url;
  const compare =
    prefs.sort === 'domain'
      ? domain
      : prefs.sort === 'title'
        ? (r: Item) => r.name
        : undefined;
  return [...list].sort(
    (a, b) =>
      Number(a.other) - Number(b.other) ||
      a.tab!.windowId - b.tab!.windowId ||
      (compare
        ? compare(a).localeCompare(compare(b))
        : prefs.sort === 'index'
          ? a.tab!.index - b.tab!.index
          : 0),
  );
}
export function searchRows(
  { recent, slots }: Pick<Model, 'recent' | 'slots'>,
  q: string,
) {
  // 已打开的编号页已在 recent 中。只补入尚未打开的永久绑定，保留同网址的多个真实标签。
  return [...recent, ...slots.filter((row) => row.saved && !row.tab)]
    .map((row) => ({ row, rank: score(row, q) }))
    .filter((hit) => hit.rank > 0)
    .sort(
      (a, b) => Number(!!b.row.key) - Number(!!a.row.key) || b.rank - a.rank,
    )
    .map((hit) => hit.row);
}

export function closedTabs(sessions: chrome.sessions.Session[]): Item[] {
  const rows: Item[] = [];
  const extension = chrome.runtime.getURL('');
  for (const { tab } of sessions) {
    if (
      !tab?.sessionId ||
      !tab.url ||
      tab.incognito ||
      tab.url.startsWith(extension)
    )
      continue;
    rows.push({
      sessionId: tab.sessionId,
      name: tab.title || tab.url,
      url: tab.url,
      alias: '',
      key: '',
      saved: false,
    });
    if (rows.length === 20) break;
  }
  return rows;
}
