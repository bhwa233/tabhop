import { pinyin } from 'pinyin-pro';
import type { Item, Model } from './model';
import { webUrl } from './shared.js';

export const sources = [
  'any',
  'numbered',
  'running',
  'opened',
  'bookmark',
  'closed',
] as const;
export type Scope = (typeof sources)[number];
const phonetics = new Map<string, string>();
function score(row: Item, q: string) {
  const titles = [row.name, row.tab?.title || '', row.alias].map((s) =>
    s.toLowerCase(),
  );
  if (titles.includes(q)) return 5;
  if (titles.some((s) => s.startsWith(q))) return 4;
  if (titles.some((s) => s.includes(q))) return 3;
  if (row.url.toLowerCase().includes(q)) return 2;
  if (!/^[a-z]+$/.test(q)) return 0;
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
function external(url: string, title: string | undefined): Item {
  return { url, name: title || url, alias: '', saved: false, key: '' };
}
export function bookmarkRows(
  nodes: chrome.bookmarks.BookmarkTreeNode[],
): Item[] {
  return nodes.flatMap(({ url, title }) =>
    url && webUrl(url)
      ? [
          {
            ...external(url, title),
            kind: 'bookmark' as const,
            bookmarked: true,
          },
        ]
      : [],
  );
}
export function closedRows(sessions: chrome.sessions.Session[], base: string) {
  const rows: Item[] = [];
  for (const { tab, window: win, lastModified } of sessions) {
    const timestamp = lastModified * 1000;
    const children: Item[] = [];
    for (const entry of tab ? [tab] : win?.tabs || []) {
      const url = entry.url || entry.pendingUrl;
      if (
        !url ||
        url.startsWith(base) ||
        entry.incognito ||
        (!entry.sessionId && !webUrl(url))
      )
        continue;
      children.push({
        ...external(url, entry.title),
        kind: 'closed',
        timestamp,
        sessionId: entry.sessionId,
      });
    }
    if (!children.length) continue;
    if (win?.sessionId)
      rows.push({
        ...external('', undefined),
        kind: 'window',
        sessionId: win.sessionId,
        children,
        timestamp,
      });
    else rows.push(...children);
  }
  return rows;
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
  {
    recent,
    slots,
    opened,
  }: Pick<Model, 'recent' | 'slots'> & Partial<Pick<Model, 'opened'>>,
  q: string,
  scope: Scope,
  books: Item[],
  closed: Item[],
) {
  if (scope === 'opened')
    return (opened ?? []).filter((row) => score(row, q) > 0);
  const results: Item[] = [];
  const used = new Set<string>();
  const stars = new Set(books.map((r) => r.url));
  const add = (group: Scope, rows: Item[]) => {
    if (scope !== 'any' && scope !== group) return;
    const ranked = rows
      .map((row) => ({
        row,
        rank:
          score(row, q) ||
          (group === 'bookmark' || (row.tab && stars.has(row.url)) ? 1 : 0),
      }))
      .filter((r) => r.rank)
      .sort((a, b) => b.rank - a.rank);
    for (const { row } of ranked) {
      if (!row.tab && used.has(row.url)) continue;
      used.add(row.url);
      results.push({ ...row, group, bookmarked: stars.has(row.url) });
    }
  };
  add('numbered', [
    ...recent.filter((r) => r.key),
    ...slots.filter((r) => !r.tab),
  ]);
  add('running', scope === 'running' ? recent : recent.filter((r) => !r.key));
  add('bookmark', books);
  add(
    'closed',
    closed.flatMap((r) => r.children ?? [r]),
  );
  return results;
}
